<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class DocumentOcrResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'status' => $this->ocr_status,
            'language' => $this->ocr_language,
            'mode' => $this->ocr_mode ?? 'text',
            'analysis' => $this->ocr_analysis,
            'text' => $this->ocr_text,
            'result_language' => $this->ocr_result_language,
            'form_revision' => $this->form_revision,
            'verified_at' => $this->verified_form['verified_at'] ?? null,
            'error' => $this->ocr_error,
            'pages' => $this->ocr_pages,
            'processed_pages' => $this->ocr_processed_pages,
            'completed_at' => $this->ocr_completed_at?->toIso8601String(),
        ];
    }
}
