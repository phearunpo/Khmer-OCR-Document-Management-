<?php

namespace Tests\Unit;

use App\Support\CsvSanitizer;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;

class CsvSanitizerTest extends TestCase
{
    #[TestWith(['=SUM(A1:A2)', "'=SUM(A1:A2)"])]
    #[TestWith(['+855 12 345 678', "'+855 12 345 678"])]
    #[TestWith(['-100', "'-100"])]
    #[TestWith(['@cmd', "'@cmd"])]
    #[TestWith([" \t\n=HYPERLINK(\"bad\")", "' \t\n=HYPERLINK(\"bad\")"])]
    public function test_escape_prefixes_spreadsheet_formula_triggers(string $input, string $expected): void
    {
        $this->assertSame($expected, CsvSanitizer::escape($input));
    }

    #[TestWith([''])]
    #[TestWith(['report.pdf'])]
    #[TestWith(['សុខ ដារា'])]
    #[TestWith(['user@example.com'])]
    #[TestWith(['A=B+C-D'])]
    public function test_escape_leaves_safe_values_unchanged(string $value): void
    {
        $this->assertSame($value, CsvSanitizer::escape($value));
    }
}
