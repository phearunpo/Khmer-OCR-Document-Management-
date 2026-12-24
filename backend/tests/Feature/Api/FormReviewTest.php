<?php

namespace Tests\Feature\Api;

use App\Jobs\ProcessDocumentOcr;
use App\Models\Document;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class FormReviewTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_can_save_drafts_and_export_only_confirmed_fields(): void
    {
        $user = User::factory()->create();
        $fields = array_fill_keys(['full_name_kh', 'sex', 'dob', 'id_number', 'phone', 'address'], [
            'value' => '', 'recognized_value' => '', 'confirmed' => false, 'confidence' => null, 'page' => null, 'bbox' => null,
        ]);
        $revision = (string) Str::uuid();
        $document = Document::factory()->for($user)->create([
            'ocr_status' => 'completed', 'ocr_text' => 'Original text', 'form_revision' => $revision,
            'ocr_analysis' => ['doc_type' => 'admin_request_form', 'fields' => $fields],
        ]);
        $url = '/api/documents/'.$document->id.'/ocr/form';
        Sanctum::actingAs($user);
        $edits = array_fill_keys(array_keys($fields), ['value' => '', 'confirmed' => false]);
        $edits['full_name_kh'] = ['value' => 'សុខ ដារា', 'confirmed' => true];

        $draft = $this->putJson($url, ['revision' => $revision, 'fields' => $edits])
            ->assertOk()->assertJsonPath('data.analysis.fields.full_name_kh.value', 'សុខ ដារា')
            ->assertJsonPath('data.analysis.fields.full_name_kh.recognized_value', '');
        $this->getJson($url.'/download')->assertConflict();
        $this->putJson($url, ['revision' => $revision, 'fields' => $edits])->assertConflict();

        $edits['sex'] = ['value' => 'ប្រុស', 'confirmed' => true];
        $edits['dob']['confirmed'] = true;
        $edits['id_number'] = ['value' => '012345678', 'confirmed' => true];
        $edits['phone'] = ['value' => '012 345 678', 'confirmed' => true];
        $edits['address'] = ['value' => 'ភ្នំពេញ', 'confirmed' => true];
        $this->putJson($url, ['revision' => $draft->json('data.form_revision'), 'fields' => $edits])->assertOk();
        $this->getJson($url.'/download')->assertOk()->assertJsonPath('fields.address.value', 'ភ្នំពេញ')
            ->assertJsonPath('fields.sex.value', 'ប្រុស')->assertJsonPath('fields.id_number.value', '012345678')
            ->assertJsonPath('fields.phone.value', '012 345 678')
            ->assertJsonPath('fields.dob.value', '')->assertJsonPath('fields.dob.confirmed', true);
        Queue::fake();
        $this->postJson('/api/documents/'.$document->id.'/ocr', ['language' => 'khm', 'mode' => 'form'])
            ->assertAccepted()->assertJsonPath('data.text', 'Original text');
        $document->refresh();
        $this->putJson($url, ['revision' => $document->form_revision, 'fields' => $edits])->assertConflict();
        (new ProcessDocumentOcr($document->id, $document->ocr_run_id))->failed(null);
        $this->getJson($url.'/download')->assertOk()->assertJsonPath('fields.full_name_kh.value', 'សុខ ដារា');
        $this->getJson('/api/documents/'.$document->id.'/ocr/download')->assertOk()->assertStreamedContent('Original text');
    }

    public function test_review_and_verified_export_are_private_to_the_document_owner(): void
    {
        $document = Document::factory()->create();
        $url = '/api/documents/'.$document->id.'/ocr/form';
        $this->putJson($url)->assertUnauthorized();
        $this->getJson($url.'/download')->assertUnauthorized();
        Sanctum::actingAs(User::factory()->create());
        $this->putJson($url)->assertNotFound();
        $this->getJson($url.'/download')->assertNotFound();
        Sanctum::actingAs($document->user);
        $this->putJson($url, ['revision' => (string) Str::uuid(), 'fields' => ['bogus' => []]])
            ->assertUnprocessable()->assertJsonValidationErrors('fields');
    }

    public function test_owner_can_export_all_verified_forms_as_utf8_csv_with_formula_protection(): void
    {
        $this->getJson('/api/documents/forms/export')->assertUnauthorized();

        $user = User::factory()->create();
        $otherUser = User::factory()->create();

        $verifiedDoc = Document::factory()->for($user)->create([
            'original_name' => 'request-1.pdf',
            'verified_form' => [
                'doc_type' => 'admin_request_form',
                'verified_at' => '2026-12-13T00:00:00+00:00',
                'fields' => [
                    'full_name_kh' => ['value' => 'សុខ ដារា', 'confirmed' => true],
                    'sex' => ['value' => 'ប្រុស', 'confirmed' => true],
                    'dob' => ['value' => '2003-08-14', 'confirmed' => true],
                    'id_number' => ['value' => '012345678', 'confirmed' => true],
                    'phone' => ['value' => '+855 12 345 678', 'confirmed' => true],
                    'address' => ['value' => '=HYPERLINK("bad")', 'confirmed' => true],
                ],
            ],
        ]);
        Document::factory()->for($user)->create([
            'original_name' => 'unverified.pdf',
            'verified_form' => null,
        ]);
        Document::factory()->for($otherUser)->create([
            'original_name' => 'other-user.pdf',
            'verified_form' => [
                'doc_type' => 'admin_request_form',
                'verified_at' => '2026-12-13T00:00:00+00:00',
                'fields' => [
                    'full_name_kh' => ['value' => 'Other Person', 'confirmed' => true],
                ],
            ],
        ]);

        Sanctum::actingAs($user);

        $response = $this->get('/api/documents/forms/export');
        $response->assertOk();
        $csv = $response->streamedContent();

        $this->assertStringStartsWith("\xEF\xBB\xBF", $csv);
        $lines = array_values(array_filter(preg_split('/\r\n|\r|\n/', substr($csv, 3))));
        $this->assertCount(2, $lines);
        $this->assertSame('document_id,document_name,verified_at,full_name_kh,sex,dob,id_number,phone,address', $lines[0]);
        $row = str_getcsv($lines[1], ',', '"', '');
        $this->assertSame((string) $verifiedDoc->id, $row[0]);
        $this->assertSame('request-1.pdf', $row[1]);
        $this->assertSame('សុខ ដារា', $row[3]);
        $this->assertSame("'+855 12 345 678", $row[7]);
        $this->assertSame("'=HYPERLINK(\"bad\")", $row[8]);
    }

    public function test_verified_forms_csv_export_returns_header_only_when_none_verified(): void
    {
        $user = User::factory()->create();
        Document::factory()->for($user)->create(['verified_form' => null]);

        Sanctum::actingAs($user);

        $response = $this->get('/api/documents/forms/export');
        $response->assertOk();
        $csv = $response->streamedContent();
        $this->assertStringStartsWith("\xEF\xBB\xBF", $csv);
        $lines = array_values(array_filter(preg_split('/\r\n|\r|\n/', substr($csv, 3))));
        $this->assertSame(
            ['document_id,document_name,verified_at,full_name_kh,sex,dob,id_number,phone,address'],
            $lines,
        );
    }

    public function test_saving_form_edits_preserves_original_recognized_value_and_location_metadata(): void
    {
        $user = User::factory()->create();
        $fields = array_fill_keys(['full_name_kh', 'sex', 'dob', 'id_number', 'phone', 'address'], [
            'value' => '', 'recognized_value' => '', 'confirmed' => false, 'confidence' => null, 'page' => null, 'bbox' => null,
        ]);
        $fields['dob'] = [
            'value' => '2003-08-14',
            'recognized_value' => '១៤/០៨/២០០៣',
            'confirmed' => false,
            'confidence' => 91.5,
            'page' => 2,
            'bbox' => [0.1, 0.2, 0.5, 0.25],
        ];
        $revision = (string) Str::uuid();
        $document = Document::factory()->for($user)->create([
            'ocr_status' => 'completed',
            'form_revision' => $revision,
            'ocr_analysis' => ['doc_type' => 'admin_request_form', 'fields' => $fields],
        ]);

        Sanctum::actingAs($user);
        $edits = array_fill_keys(array_keys($fields), ['value' => '', 'confirmed' => false]);
        $edits['dob'] = ['value' => '2003-08-15', 'confirmed' => true];

        $this->putJson('/api/documents/'.$document->id.'/ocr/form', [
            'revision' => $revision,
            'fields' => $edits,
        ])->assertOk()
            ->assertJsonPath('data.analysis.fields.dob.value', '2003-08-15')
            ->assertJsonPath('data.analysis.fields.dob.recognized_value', '១៤/០៨/២០០៣')
            ->assertJsonPath('data.analysis.fields.dob.confidence', 91.5)
            ->assertJsonPath('data.analysis.fields.dob.page', 2)
            ->assertJsonPath('data.analysis.fields.dob.bbox', [0.1, 0.2, 0.5, 0.25]);
    }

    public function test_verified_form_json_and_csv_exports_set_private_no_store_and_nosniff_headers(): void
    {
        $user = User::factory()->create();
        $document = Document::factory()->for($user)->create([
            'verified_form' => [
                'doc_type' => 'admin_request_form',
                'verified_at' => '2026-12-20T00:00:00+00:00',
                'fields' => [],
            ],
        ]);
        Sanctum::actingAs($user);

        $jsonResponse = $this->get('/api/documents/'.$document->id.'/ocr/form/download')
            ->assertOk()
            ->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->assertStringContainsString('no-store', (string) $jsonResponse->headers->get('Cache-Control'));
        $this->assertStringContainsString('private', (string) $jsonResponse->headers->get('Cache-Control'));

        $csvResponse = $this->get('/api/documents/forms/export')
            ->assertOk()
            ->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->assertStringContainsString('no-store', (string) $csvResponse->headers->get('Cache-Control'));
        $this->assertStringContainsString('private', (string) $csvResponse->headers->get('Cache-Control'));
    }

    public function test_form_review_validation_rejects_invalid_revision_and_overlong_field_values(): void
    {
        $user = User::factory()->create();
        $fields = array_fill_keys(['full_name_kh', 'sex', 'dob', 'id_number', 'phone', 'address'], [
            'value' => '', 'recognized_value' => '', 'confirmed' => false, 'confidence' => null, 'page' => null, 'bbox' => null,
        ]);
        $document = Document::factory()->for($user)->create([
            'ocr_status' => 'completed',
            'form_revision' => (string) Str::uuid(),
            'ocr_analysis' => ['doc_type' => 'admin_request_form', 'fields' => $fields],
        ]);
        Sanctum::actingAs($user);

        $edits = array_fill_keys(array_keys($fields), ['value' => '', 'confirmed' => false]);
        $edits['address'] = ['value' => str_repeat('a', 2001), 'confirmed' => false];

        $this->putJson('/api/documents/'.$document->id.'/ocr/form', [
            'revision' => 'not-a-uuid',
            'fields' => $edits,
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['revision', 'fields.address.value']);
    }
}
