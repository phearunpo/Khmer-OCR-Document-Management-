import unittest

from document_analysis import (
    box,
    cell,
    column_labels,
    contains,
    expanded_rows,
    finish_table,
    has_time,
    header_row_count,
    visual_lines,
    words_text,
)


def word(text, x0, y0, x1=None, y1=None):
    return {
        "text": text,
        "x0": x0,
        "y0": y0,
        "x1": x0 + 20 if x1 is None else x1,
        "y1": y0 + 10 if y1 is None else y1,
    }


class DocumentHelpersTest(unittest.TestCase):
    def test_has_time_recognizes_khmer_and_ascii_formats(self):
        self.assertTrue(has_time("08:30"))
        self.assertTrue(has_time("៨:៣០"))
        self.assertTrue(has_time("2:15 PM"))
        self.assertTrue(has_time("14h00"))
        self.assertFalse(has_time("Room 204"))
        self.assertFalse(has_time("2026-12-10"))

    def test_visual_lines_orders_words_by_row_then_horizontal_position(self):
        words = [
            word("Activity", 60, 11),
            word("Time", 10, 10),
            word("Meeting", 60, 40),
            word("09:00", 10, 39),
        ]
        self.assertEqual("Time Activity\n09:00 Meeting", words_text(words))
        self.assertEqual([], visual_lines([]))

    def test_header_row_count_and_column_labels_handle_spanned_headers(self):
        rows = [
            [cell("Weekly Schedule", colspan=2), None],
            [cell("Time"), cell("Activity")],
            [cell("08:00"), cell("Opening")],
        ]
        self.assertEqual(2, header_row_count(rows))
        table = {"columns": 2, "rows": rows, "header_rows": 2}
        self.assertEqual(["Time", "Activity"], column_labels(table))
        expanded = expanded_rows(table)
        self.assertEqual("Weekly Schedule", expanded[0][1]["text"])

    def test_finish_table_marks_ocr_review_reasons_and_rejects_degenerate_tables(self):
        self.assertIsNone(finish_table([0, 0, 10, 10], [[cell("Only one row"), cell("B")]], 2, "ocr"))
        self.assertIsNone(finish_table([0, 0, 10, 10], [[cell(""), cell("")], [cell(""), cell("")]], 2, "ocr"))

        low_conf_word = {"text": "08:00", "confidence": 55}
        rows = [
            [cell("Time"), cell("Activity")],
            [cell("08:00", words=[low_conf_word]), cell("")],
        ]
        table = finish_table([0, 0, 100, 50], rows, 2, "ocr", inferred=False)
        self.assertIsNotNone(table)
        self.assertTrue(table["rows"][1][0]["needs_review"])
        self.assertIn("low OCR score", table["rows"][1][0]["review_reason"])
        self.assertTrue(table["rows"][1][1]["needs_review"])
        self.assertIn("No text was recognized", table["rows"][1][1]["review_reason"])

    def test_box_and_contains_compute_bounds_and_center_membership(self):
        self.assertEqual([0, 0, 0, 0], box([]))
        first = word("A", 10, 20, x1=30, y1=35)
        second = word("B", 25, 15, x1=50, y1=40)
        bounds = box([first, second])
        self.assertEqual([10, 15, 50, 40], bounds)
        self.assertTrue(contains(bounds, word("inside", 20, 20, x1=30, y1=30)))
        self.assertFalse(contains(bounds, word("outside", 60, 20, x1=80, y1=30)))

    def test_column_labels_falls_back_to_numbered_columns_without_headers(self):
        rows = [[cell("A"), cell("B"), cell("C")]]
        table = {"columns": 3, "rows": rows, "header_rows": 0}
        self.assertEqual(["Column 1", "Column 2", "Column 3"], column_labels(table))

    def test_cell_computes_average_confidence_and_review_threshold_boundary(self):
        passing = cell("OK", words=[{"confidence": 70}, {"confidence": 90}])
        self.assertEqual(80.0, passing["confidence"])
        self.assertFalse(passing["needs_review"])

        borderline = cell("Check", words=[{"confidence": 69}, {"confidence": 95}])
        self.assertEqual(82.0, borderline["confidence"])
        self.assertTrue(borderline["needs_review"])

    def test_expanded_rows_clamps_out_of_bounds_spans_and_has_time_rejects_invalid_hours(self):
        rows = [
            [cell("Merged", rowspan=5, colspan=4), None],
            [None, cell("Tail")],
        ]
        expanded = expanded_rows({"columns": 2, "rows": rows})
        self.assertEqual("Merged", expanded[0][0]["text"])
        self.assertEqual("Merged", expanded[0][1]["text"])
        self.assertEqual("Merged", expanded[1][0]["text"])
        self.assertEqual("Tail", expanded[1][1]["text"])

        self.assertTrue(has_time("23:59"))
        self.assertTrue(has_time("១៤h៣០"))
        self.assertTrue(has_time("12 a.m."))
        self.assertFalse(has_time("24:00"))
        self.assertFalse(has_time("25:10"))

    def test_words_text_handles_empty_input_and_header_row_count_rejects_non_headers(self):
        self.assertEqual("", words_text([]))
        self.assertEqual("Solo", words_text([word("Solo", 5, 5)]))

        no_header_rows = [
            [cell("Alpha"), cell("Beta")],
            [cell("Gamma"), cell("Delta")],
        ]
        self.assertEqual(0, header_row_count(no_header_rows))

        single_value_header = [
            [cell("Time"), cell("")],
            [cell("08:00"), cell("Opening")],
        ]
        self.assertEqual(0, header_row_count(single_value_header))

    def test_finish_table_marks_inferred_boundaries_and_sets_column_labels(self):
        rows = [
            [cell("Time", inferred=True), cell("Activity", inferred=True)],
            [cell("08:30", inferred=True), cell("Briefing", inferred=True)],
        ]
        table = finish_table([0, 0, 120, 60], rows, 2, "ocr", inferred=True)
        self.assertIsNotNone(table)
        self.assertTrue(table["inferred"])
        self.assertEqual(["Time", "Activity"], table["column_labels"])
        self.assertTrue(table["rows"][1][0]["needs_review"])
        self.assertIn("inferred", table["rows"][1][0]["review_reason"])


if __name__ == "__main__":
    unittest.main()
