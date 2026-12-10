import unittest

from document_analysis import (
    cell,
    column_labels,
    expanded_rows,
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


if __name__ == "__main__":
    unittest.main()
