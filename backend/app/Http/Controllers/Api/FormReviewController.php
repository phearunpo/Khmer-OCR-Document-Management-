<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\DocumentOcrResource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

class FormReviewController extends Controller
{
    private const FIELD_KEYS = ['full_name_kh', 'sex', 'dob', 'id_number', 'phone', 'address'];

    public function update(Request $request, int $document): DocumentOcrResource
    {
        $ownerDocuments = $request->user()->documents();
        $record = (clone $ownerDocuments)->findOrFail($document);
        $fieldList = implode(',', self::FIELD_KEYS);
        $data = $request->validate([
            'revision' => ['required', 'uuid'],
            'fields' => ['required', 'array:'.$fieldList, 'required_array_keys:'.$fieldList],
            'fields.*' => ['required', 'array:value,confirmed'],
            'fields.*.value' => ['present', 'nullable', 'string', 'max:2000'],
            'fields.*.confirmed' => ['required', 'boolean'],
        ]);

        $analysis = $record->ocr_analysis;
        abort_unless($record->form_revision === $data['revision'] && isset($analysis['fields']), 409,
            'This form has changed. Refresh before saving your corrections.');

        $verified = true;
        foreach (self::FIELD_KEYS as $key) {
            $edit = $data['fields'][$key];
            $analysis['fields'][$key] = array_merge([
                'value' => '', 'recognized_value' => '', 'confirmed' => false,
                'confidence' => null, 'page' => null, 'bbox' => null,
            ], $analysis['fields'][$key] ?? []);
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
            'X-Content-Type-Options' => 'nosniff',
        ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    }

    public function exportCsv(Request $request): StreamedResponse
    {
        $documents = $request->user()->documents()
            ->whereNotNull('verified_form')
            ->orderByDesc('updated_at')
            ->orderByDesc('id');

        return response()->streamDownload(function () use ($documents): void {
            $output = fopen('php://output', 'wb');
            fwrite($output, "\xEF\xBB\xBF");
            fputcsv($output, array_merge(
                ['document_id', 'document_name', 'verified_at'],
                self::FIELD_KEYS,
            ), ',', '"', '');

            foreach ($documents->cursor() as $document) {
                $verified = $document->verified_form ?? [];
                $fields = $verified['fields'] ?? [];
                $row = [
                    $document->id,
                    $this->protectCsvValue($document->original_name),
                    $this->protectCsvValue((string) ($verified['verified_at'] ?? '')),
                ];

                foreach (self::FIELD_KEYS as $key) {
                    $row[] = $this->protectCsvValue((string) ($fields[$key]['value'] ?? ''));
                }

                fputcsv($output, $row, ',', '"', '');
            }

            fclose($output);
        }, 'verified-forms.csv', [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function protectCsvValue(string $value): string
    {
        return preg_match('/^[\t\r\n ]*[=+\-@]/', $value) === 1
            ? "'".$value
            : $value;
    }
}
