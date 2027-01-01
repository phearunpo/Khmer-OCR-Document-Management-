<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreDocumentRequest;
use App\Http\Resources\DocumentResource;
use Closure;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\Storage;
use RuntimeException;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

class DocumentController extends Controller
{
    public function summary(Request $request): JsonResponse
    {
        $userDocuments = $request->user()->documents();
        $counts = (clone $userDocuments)
            ->selectRaw('mime_type, COUNT(*) AS aggregate')
            ->groupBy('mime_type')
            ->pluck('aggregate', 'mime_type');
        $pdfCount = (int) ($counts['application/pdf'] ?? 0);
        $imageCount = (int) ($counts['image/png'] ?? 0)
            + (int) ($counts['image/jpeg'] ?? 0);
        $ocrNotStartedCount = (clone $userDocuments)
            ->where('ocr_status', 'not_started')
            ->count();
        $ocrCompletedCount = (clone $userDocuments)
            ->where('ocr_status', 'completed')
            ->count();
        $ocrProcessingCount = (clone $userDocuments)
            ->whereIn('ocr_status', ['queued', 'processing'])
            ->count();
        $ocrFailedCount = (clone $userDocuments)
            ->where('ocr_status', 'failed')
            ->count();
        $verifiedFormsCount = (clone $userDocuments)
            ->whereNotNull('verified_form')
            ->count();
        $favoritesCount = (clone $userDocuments)
            ->where('is_favorite', true)
            ->count();
        $archivedCount = (clone $userDocuments)
            ->whereNotNull('archived_at')
            ->count();
        $totalSizeBytes = (int) (clone $userDocuments)->sum('file_size');

        return response()->json([
            'data' => [
                'total' => $counts->sum(),
                'pdf' => $pdfCount,
                'image' => $imageCount,
                'total_size_bytes' => $totalSizeBytes,
                'ocr_not_started' => $ocrNotStartedCount,
                'ocr_completed' => $ocrCompletedCount,
                'ocr_processing' => $ocrProcessingCount,
                'ocr_failed' => $ocrFailedCount,
                'verified_forms' => $verifiedFormsCount,
                'favorites' => $favoritesCount,
                'archived' => $archivedCount,
            ],
        ]);
    }

    public function index(Request $request): AnonymousResourceCollection
    {
        $filters = $this->documentFilters($request, includePagination: true);
        $sortColumn = $this->sortColumn($filters['sort'] ?? 'date');
        $sortDirection = $filters['direction'] ?? 'desc';

        $documents = $this->filteredDocuments($request, $filters)
            ->orderBy($sortColumn, $sortDirection)
            ->orderByDesc('id')
            ->paginate($filters['per_page'] ?? 10)
            ->withQueryString();

        return DocumentResource::collection($documents);
    }

    public function export(Request $request): StreamedResponse
    {
        $filters = $this->documentFilters($request);
        $sortColumn = $this->sortColumn($filters['sort'] ?? 'date');
        $sortDirection = $filters['direction'] ?? 'desc';
        $documents = $this->filteredDocuments($request, $filters)
            ->orderBy($sortColumn, $sortDirection)
            ->orderByDesc('id');

        return response()->streamDownload(function () use ($documents): void {
            $output = fopen('php://output', 'wb');
            fputcsv($output, [
                'id',
                'name',
                'type',
                'mime_type',
                'size_bytes',
                'created_at',
                'is_favorite',
                'is_archived',
                'ocr_status',
                'has_verified_form',
            ], ',', '"', '');

            foreach ($documents->cursor() as $document) {
                fputcsv($output, [
                    $document->id,
                    $this->protectCsvValue($document->original_name),
                    $document->mime_type === 'application/pdf' ? 'PDF' : 'Image',
                    $document->mime_type,
                    $document->file_size,
                    $document->created_at->toIso8601String(),
                    $document->is_favorite ? 1 : 0,
                    $document->archived_at !== null ? 1 : 0,
                    $document->ocr_status,
                    $document->verified_form !== null ? 1 : 0,
                ], ',', '"', '');
            }

            fclose($output);
        }, 'documents.csv', [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function documentFilters(Request $request, bool $includePagination = false): array
    {
        $rules = [
            'search' => ['sometimes', 'string', 'max:255'],
            'type' => ['sometimes', 'in:PDF,Image'],
            'ocr_status' => ['sometimes', 'in:not_started,queued,processing,completed,failed'],
            'sort' => ['sometimes', 'in:name,date,size,ocr_status'],
            'direction' => ['sometimes', 'in:asc,desc'],
            'favorites' => ['sometimes', 'boolean'],
            'archived' => ['sometimes', 'boolean'],
            'verified_forms' => ['sometimes', 'boolean'],
            'has_notes' => ['sometimes', 'boolean'],
            'min_size' => ['sometimes', 'integer', 'min:0'],
            'max_size' => array_filter([
                'sometimes',
                'integer',
                'min:0',
                $request->filled('min_size') ? 'gte:min_size' : null,
            ]),
        ];

        if ($includePagination) {
            $rules['page'] = ['sometimes', 'integer', 'min:1'];
            $rules['per_page'] = ['sometimes', 'integer', 'min:1', 'max:100'];
        }

        return $request->validate($rules);
    }

    private function filteredDocuments(Request $request, array $filters): HasMany
    {
        return $request->user()->documents()
            ->when(
                $filters['search'] ?? null,
                fn ($query, $search) => $query->where(function ($subQuery) use ($search): void {
                    $subQuery
                        ->whereLike('original_name', "%{$search}%")
                        ->orWhereLike('ocr_text', "%{$search}%")
                        ->orWhereLike('notes', "%{$search}%");
                }),
            )
            ->when(
                $filters['type'] ?? null,
                fn ($query, $type) => $type === 'PDF'
                    ? $query->where('mime_type', 'application/pdf')
                    : $query->whereIn('mime_type', ['image/png', 'image/jpeg']),
            )
            ->when(
                $filters['ocr_status'] ?? null,
                fn ($query, $ocrStatus) => $query->where('ocr_status', $ocrStatus),
            )
            ->when(
                filter_var($filters['favorites'] ?? false, FILTER_VALIDATE_BOOLEAN),
                fn ($query) => $query->where('is_favorite', true),
            )
            ->when(
                filter_var($filters['verified_forms'] ?? false, FILTER_VALIDATE_BOOLEAN),
                fn ($query) => $query->whereNotNull('verified_form'),
            )
            ->when(
                filter_var($filters['has_notes'] ?? false, FILTER_VALIDATE_BOOLEAN),
                fn ($query) => $query->whereNotNull('notes')->where('notes', '!=', ''),
            )
            ->when(
                isset($filters['min_size']),
                fn ($query) => $query->where('file_size', '>=', (int) $filters['min_size']),
            )
            ->when(
                isset($filters['max_size']),
                fn ($query) => $query->where('file_size', '<=', (int) $filters['max_size']),
            )
            ->when(
                filter_var($filters['archived'] ?? false, FILTER_VALIDATE_BOOLEAN),
                fn ($query) => $query->whereNotNull('archived_at'),
                fn ($query) => $query->whereNull('archived_at'),
            );
    }

    private function sortColumn(string $sort): string
    {
        return match ($sort) {
            'name' => 'original_name',
            'size' => 'file_size',
            'ocr_status' => 'ocr_status',
            default => 'created_at',
        };
    }

    private function protectCsvValue(string $value): string
    {
        return preg_match('/^[\t\r\n ]*[=+\-@]/', $value) === 1
            ? "'".$value
            : $value;
    }

    public function show(Request $request, int $document): DocumentResource
    {
        $document = $request->user()->documents()->findOrFail($document);

        return new DocumentResource($document);
    }

    public function store(StoreDocumentRequest $request): JsonResponse
    {
        $file = $request->file('file');
        $user = $request->user();
        $path = $file->store('documents/'.$user->getKey(), 'local');

        if ($path === false) {
            throw new RuntimeException('Unable to store the uploaded document.');
        }

        try {
            $document = $user->documents()->create([
                'original_name' => $file->getClientOriginalName(),
                'disk' => 'local',
                'path' => $path,
                'mime_type' => $file->getMimeType(),
                'file_size' => $file->getSize(),
            ]);
        } catch (Throwable $exception) {
            Storage::disk('local')->delete($path);

            throw $exception;
        }

        return (new DocumentResource($document))
            ->response()
            ->setStatusCode(201);
    }

    public function update(Request $request, int $document): DocumentResource
    {
        $document = $request->user()->documents()->findOrFail($document);
        $allowedExtensions = match ($document->mime_type) {
            'application/pdf' => ['pdf'],
            'image/png' => ['png'],
            'image/jpeg' => ['jpg', 'jpeg'],
            default => [],
        };
        $validated = $request->validate([
            'name' => [
                'required',
                'string',
                'max:255',
                'not_regex:/[\/\\\\]/',
                'not_regex:/[\x00-\x1F\x7F]/',
                function (string $attribute, mixed $value, Closure $fail) use ($allowedExtensions): void {
                    if (! is_string($value)) {
                        return;
                    }

                    $extension = strtolower(pathinfo($value, PATHINFO_EXTENSION));

                    if (! in_array($extension, $allowedExtensions, true)) {
                        $fail('The name extension must match the document file type.');
                    }
                },
            ],
        ]);
        $document->update(['original_name' => $validated['name']]);

        return new DocumentResource($document);
    }

    public function updateFavorite(Request $request, int $document): DocumentResource
    {
        $validated = $request->validate([
            'is_favorite' => ['required', 'boolean'],
        ]);
        $document = $request->user()->documents()->findOrFail($document);
        $document->update(['is_favorite' => $validated['is_favorite']]);

        return new DocumentResource($document);
    }

    public function updateArchive(Request $request, int $document): DocumentResource
    {
        $validated = $request->validate([
            'archived' => ['required', 'boolean'],
        ]);
        $document = $request->user()->documents()->findOrFail($document);
        $document->update([
            'archived_at' => $validated['archived'] ? now() : null,
        ]);

        return new DocumentResource($document);
    }

    public function showNotes(Request $request, int $document): JsonResponse
    {
        $document = $request->user()->documents()->findOrFail($document);

        return response()->json([
            'data' => [
                'notes' => $document->notes,
            ],
        ]);
    }

    public function updateNotes(Request $request, int $document): JsonResponse
    {
        $validated = $request->validate([
            'notes' => ['present', 'nullable', 'string', 'max:10000'],
        ]);
        $document = $request->user()->documents()->findOrFail($document);
        $document->update(['notes' => $validated['notes']]);

        return response()->json([
            'data' => [
                'notes' => $document->notes,
            ],
        ]);
    }

    public function download(Request $request, int $document): StreamedResponse
    {
        $document = $request->user()->documents()->findOrFail($document);

        return Storage::disk($document->disk)->download(
            $document->path,
            $document->original_name,
            [
                'Content-Type' => $document->mime_type,
                'Cache-Control' => 'private, no-store',
                'X-Content-Type-Options' => 'nosniff',
            ],
        );
    }

    public function preview(Request $request, int $document): StreamedResponse
    {
        $document = $request->user()->documents()->findOrFail($document);

        return Storage::disk($document->disk)->response(
            $document->path,
            $document->original_name,
            [
                'Content-Type' => $document->mime_type,
                'Cache-Control' => 'private, no-store',
                'X-Content-Type-Options' => 'nosniff',
            ],
            'inline',
        );
    }

    public function destroy(Request $request, int $document): JsonResponse
    {
        $document = $request->user()->documents()->findOrFail($document);

        if (! Storage::disk($document->disk)->delete($document->path)) {
            throw new RuntimeException('Unable to delete the stored document.');
        }

        $document->delete();

        return response()->json(null, 204);
    }

    public function destroyMany(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:100'],
            'ids.*' => ['required', 'integer', 'distinct', 'min:1'],
        ]);
        $documents = $request->user()->documents()
            ->whereKey($validated['ids'])
            ->get();

        if ($documents->count() !== count($validated['ids'])) {
            abort(404);
        }

        foreach ($documents as $document) {
            if (! Storage::disk($document->disk)->delete($document->path)) {
                throw new RuntimeException('Unable to delete the stored document.');
            }
        }

        $request->user()->documents()
            ->whereKey($validated['ids'])
            ->delete();

        return response()->json([
            'data' => [
                'deleted' => $documents->count(),
            ],
        ]);
    }
}
