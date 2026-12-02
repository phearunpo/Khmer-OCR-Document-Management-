<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\DocumentOcrResource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class FormReviewController extends Controller
{
    public function update(Request $request, int $document): DocumentOcrResource
    {
        $ownerDocuments = $request->user()->documents();
        $record = (clone $ownerDocuments)->findOrFail($document);
        $data = $request->validate([
            'revision' => ['required', 'uuid'],
            'fields' => ['required', 'array:full_name_kh,dob,address', 'required_array_keys:full_name_kh,dob,address'],
            'fields.*' => ['required', 'array:value,confirmed'],
            'fields.*.value' => ['present', 'nullable', 'string', 'max:2000'],
            'fields.*.confirmed' => ['required', 'boolean'],
        ]);

        $analysis = $record->ocr_analysis;
        abort_unless($record->form_revision === $data['revision'] && isset($analysis['fields']), 409,
            'This form has changed. Refresh before saving your corrections.');

        $verified = true;
        foreach ($data['fields'] as $key => $edit) {
            $analysis['fields'][$key]['value'] = $edit['value'] ?? '';
            $analysis['fields'][$key]['confirmed'] = (bool) $edit['confirmed'];
            $verified = $verified && $analysis['fields'][$key]['confirmed'];
        }

        $updates = [
            'ocr_analysis' => json_encode($analysis, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
            'form_revision' => (string) Str::uuid(),
        ];
        if ($verified) {
            $snapshot = ['doc_type' => $analysis['doc_type'], 'verified_at' => now()->toIso8601String(), 'fields' => $analysis['fields']];
            $updates['verified_form'] = json_encode($snapshot, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
        }

        $updated = $ownerDocuments->whereKey($document)->where('form_revision', $data['revision'])
            ->whereNotIn('ocr_status', ['queued', 'processing'])->update($updates);
        abort_unless($updated === 1, 409, 'This form has changed. Refresh before saving your corrections.');

        return new DocumentOcrResource($record->refresh());
    }

    public function download(Request $request, int $document): JsonResponse
    {
        $record = $request->user()->documents()->findOrFail($document);
        abort_if($record->verified_form === null, 409, 'Confirm and save all fields before downloading verified JSON.');

        return response()->json($record->verified_form, 200, [
            'Content-Disposition' => 'attachment; filename="verified-form-'.$record->id.'.json"',
            'Cache-Control' => 'private, no-store',
        ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    }
}
