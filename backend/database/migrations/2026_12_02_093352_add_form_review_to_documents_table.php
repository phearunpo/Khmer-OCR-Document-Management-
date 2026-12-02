<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('documents', function (Blueprint $table): void {
            $table->string('ocr_result_language', 16)->nullable();
            $table->uuid('form_revision')->nullable();
            $table->json('verified_form')->nullable();
        });

        DB::table('documents')->where('ocr_status', 'completed')
            ->update(['ocr_result_language' => DB::raw('ocr_language')]);
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('documents', function (Blueprint $table): void {
            $table->dropColumn(['ocr_result_language', 'form_revision', 'verified_form']);
        });
    }
};
