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
}
