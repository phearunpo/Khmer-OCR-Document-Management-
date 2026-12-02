import unittest

from form_fields import form_analysis, read_form_page


def word(text, y, score=78):
    return {"text": text, "x0": 10, "x1": 90, "y0": y, "y1": y + 10, "confidence": score}


class FormFieldsTest(unittest.TestCase):
    def test_khmer_anchors_and_native_text_without_synthetic_confidence(self):
        words = [word("គោត្តនាម និង នាម៖ សុខ ដារា", 5), word("ថ្ងៃខែឆ្នាំកំណើត៖ ១៤/០៨/២០០៣", 25, None)]
        text, matches = read_form_page(words, 2, 100, 100)
        fields = form_analysis(matches, 2)["fields"]
        self.assertIn("១៤/០៨/២០០៣", text)
        self.assertEqual("សុខ ដារា", fields["full_name_kh"]["value"])
        self.assertEqual([0.1, 0.05, 0.9, 0.15], fields["full_name_kh"]["bbox"])
        self.assertEqual(2, fields["dob"]["page"])
        self.assertIsNone(fields["dob"]["confidence"])
        self.assertEqual("", fields["address"]["value"])
        self.assertIsNone(fields["address"]["bbox"])

    def test_ambiguous_repeated_fields_require_manual_entry(self):
        _, matches = read_form_page([word("Name: Dara", 5), word("Name: Other", 35)], 1, 100, 100)
        self.assertEqual("", form_analysis(matches, 1)["fields"]["full_name_kh"]["value"])
