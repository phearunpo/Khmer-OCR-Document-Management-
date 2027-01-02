<?php

namespace App\Support;

final class CsvSanitizer
{
    public static function escape(string $value): string
    {
        return preg_match('/^[\t\r\n ]*[=+\-@]/', $value) === 1
            ? "'".$value
            : $value;
    }
}
