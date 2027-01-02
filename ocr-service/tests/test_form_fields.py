import unittest

from form_fields import form_analysis, normalize_digits, normalize_dob, normalize_field_value, normalize_id_number, normalize_phone, normalize_sex, read_form_page


def word(text, y, score=78):
    return {"text": text, "x0": 10, "x1": 90, "y0": y, "y1": y + 10, "confidence": score}


class FormFieldsTest(unittest.TestCase):
    def test_khmer_anchors_and_native_text_without_synthetic_confidence(self):
        words = [
            word("គោត្តនាម និង នាម៖ សុខ ដារា", 5),
            word("ភេទ៖ ប្រុស", 15),
            word("ថ្ងៃខែឆ្នាំកំណើត៖ ១៤/០៨/២០០៣", 25, None),
            word("លេខអត្តសញ្ញាណប័ណ្ណ៖ 012345678", 35),
            word("លេខទូរស័ព្ទ៖ 012 345 678", 45),
        ]
        text, matches = read_form_page(words, 2, 100, 100)
        fields = form_analysis(matches, 2)["fields"]
        self.assertIn("១៤/០៨/២០០៣", text)
        self.assertEqual("សុខ ដារា", fields["full_name_kh"]["value"])
        self.assertEqual([0.1, 0.05, 0.9, 0.15], fields["full_name_kh"]["bbox"])
        self.assertEqual("ប្រុស", fields["sex"]["value"])
        self.assertEqual("2003-08-14", fields["dob"]["value"])
        self.assertEqual("១៤/០៨/២០០៣", fields["dob"]["recognized_value"])
        self.assertEqual(2, fields["dob"]["page"])
        self.assertIsNone(fields["dob"]["confidence"])
        self.assertEqual("012345678", fields["id_number"]["value"])
        self.assertEqual("012 345 678", fields["phone"]["value"])
        self.assertEqual("", fields["address"]["value"])
        self.assertIsNone(fields["address"]["bbox"])

    def test_normalize_dob_handles_khmer_ascii_and_invalid_dates(self):
        self.assertEqual("2003-08-14", normalize_dob("១៤/០៨/២០០៣"))
        self.assertEqual("1995-03-05", normalize_dob("5-3-1995"))
        self.assertEqual("1999-12-31", normalize_dob("1999.12.31"))
        self.assertEqual("2001-07-09", normalize_dob("09–07–2001"))
        self.assertEqual("2001-07-09", normalize_dob("2001—07—09"))
        self.assertEqual("31/02/2000", normalize_dob("31/02/2000"))
        self.assertEqual("2003-08-14", normalize_dob("១៤ សីហា ២០០៣"))
        self.assertEqual("1998-01-05", normalize_dob("ថ្ងៃទី ០៥ ខែ មករា ឆ្នាំ ១៩៩៨"))
        self.assertEqual("2003-08-14", normalize_dob("ថ្ងៃទី ១៤ ខែ សីហា ឆ្នាំ គ.ស. ២០០៣"))
        self.assertEqual("2003-08-14", normalize_dob("១៤ សីហា គ.ស. ២០០៣"))
        self.assertEqual("2003-08-14", normalize_dob("14 Aug 2003"))
        self.assertEqual("2003-08-14", normalize_dob("14-Aug-2003"))
        self.assertEqual("2003-08-14", normalize_dob("14th Aug 2003"))
        self.assertEqual("2003-08-14", normalize_dob("August 14, 2003"))
        self.assertEqual("2003-08-14", normalize_dob("August 14th, 2003"))
        self.assertEqual("2003-08-14", normalize_dob("១៤ ០៨ ២០០៣"))
        self.assertEqual("2003-08-14", normalize_dob("ថ្ងៃទី ១៤/០៨/២០០៣"))
        self.assertEqual("1995-03-05", normalize_dob("05 03 1995"))
        self.assertEqual("2003-08-14", normalize_dob("២០០៣ ០៨ ១៤"))
        self.assertEqual("1995-03-05", normalize_dob("1995 03 05"))
        self.assertEqual("2003-08-14", normalize_dob("14/08/2003."))
        self.assertEqual("", normalize_field_value("dob", None))
        self.assertEqual("មិនស្គាល់", normalize_dob("មិនស្គាល់"))

    def test_ambiguous_repeated_fields_require_manual_entry(self):
        _, matches = read_form_page([word("Name: Dara", 5), word("Name: Other", 35)], 1, 100, 100)
        self.assertEqual("", form_analysis(matches, 1)["fields"]["full_name_kh"]["value"])

    def test_khmer_digits_normalize_for_id_number_and_phone_only(self):
        words = [
            word("លេខអត្តសញ្ញាណប័ណ្ណ៖ ០១០២០៣០៤៥", 10),
            word("លេខទូរស័ព្ទ៖ ០១២ ៣៤៥ ៦៧៨", 25),
            word("អាសយដ្ឋាន៖ ផ្ទះលេខ ១២ ភ្នំពេញ", 40),
        ]
        _, matches = read_form_page(words, 1, 100, 100)
        fields = form_analysis(matches, 1)["fields"]
        self.assertEqual("010203045", fields["id_number"]["value"])
        self.assertEqual("០១០២០៣០៤៥", fields["id_number"]["recognized_value"])
        self.assertEqual("012 345 678", fields["phone"]["value"])
        self.assertEqual("០១២ ៣៤៥ ៦៧៨", fields["phone"]["recognized_value"])
        self.assertEqual("ផ្ទះលេខ ១២ ភ្នំពេញ", fields["address"]["value"])
        self.assertEqual("0123456789", normalize_digits(" ០១២៣៤៥៦៧៨៩ "))
        self.assertEqual("0123456789", normalize_digits("０１２３４５６７８９"))

    def test_collapses_extra_whitespace_and_strips_bom_or_zwsp(self):
        words = [
            word("\ufeffឈ្មោះ៖\t សុខ\u200b   ដារា ", 10),
            word("Phone:  012   345\t678 ", 25),
        ]
        text, matches = read_form_page(words, 1, 100, 100)
        fields = form_analysis(matches, 1)["fields"]
        self.assertEqual("ឈ្មោះ៖ សុខ ដារា\nPhone: 012 345 678", text)
        self.assertEqual("សុខ ដារា", fields["full_name_kh"]["value"])
        self.assertEqual("012 345 678", fields["phone"]["value"])

    def test_matches_additional_khmer_label_variants(self):
        words = [
            word("នាម និង គោត្តនាម៖ ចាន់ សុខា", 5),
            word("កើតថ្ងៃទី៖ ០១/០២/២០០០", 20),
            word("អត្តលេខ៖ ០៩៨៧៦៥៤៣២", 35),
            word("លេខទូរស័ព្ទទំនាក់ទំនង៖ ០៩៩ ១១២ ២៣៣", 50),
            word("ទីលំនៅបច្ចុប្បន្ន៖ សៀមរាប", 65),
        ]
        _, matches = read_form_page(words, 1, 100, 100)
        fields = form_analysis(matches, 1)["fields"]
        self.assertEqual("ចាន់ សុខា", fields["full_name_kh"]["value"])
        self.assertEqual("2000-02-01", fields["dob"]["value"])
        self.assertEqual("098765432", fields["id_number"]["value"])
        self.assertEqual("099 112 233", fields["phone"]["value"])
        self.assertEqual("សៀមរាប", fields["address"]["value"])

    def test_non_positive_page_dimensions_yield_none_bbox(self):
        _, matches = read_form_page([word("Name: Dara", 10)], 1, 0, 100)
        fields = form_analysis(matches, 1)["fields"]
        self.assertEqual("Dara", fields["full_name_kh"]["value"])
        self.assertIsNone(fields["full_name_kh"]["bbox"])

    def test_normalize_sex_maps_khmer_and_english_variants(self):
        self.assertEqual("ប្រុស", normalize_sex("Male"))
        self.assertEqual("ប្រុស", normalize_sex(" m "))
        self.assertEqual("ប្រុស", normalize_sex("ប"))
        self.assertEqual("ស្រី", normalize_sex("Female"))
        self.assertEqual("ស្រី", normalize_sex("F"))
        self.assertEqual("ស្រី", normalize_sex("ស"))
        self.assertEqual("ប្រុស", normalize_sex("ប្រុស / Male"))
        self.assertEqual("ស្រី", normalize_sex("ស្រី (Female)"))
        self.assertEqual("ប្រុស / ស្រី", normalize_sex("ប្រុស / ស្រី"))
        self.assertEqual("ប្រុស", normalize_sex("បុរស"))
        self.assertEqual("ស្រី", normalize_sex("នារី"))
        self.assertEqual("ប្រុស", normalize_sex("Male."))
        self.assertEqual("ស្រី", normalize_sex("ស្រី,"))
        self.assertEqual("Other", normalize_sex("Other"))
        _, matches = read_form_page([word("Gender: Female", 10)], 1, 100, 100)
        fields = form_analysis(matches, 1)["fields"]
        self.assertEqual("ស្រី", fields["sex"]["value"])
        self.assertEqual("Female", fields["sex"]["recognized_value"])

    def test_normalize_phone_cleans_dashes_and_country_code_spacing(self):
        self.assertEqual("+855 12-345-678", normalize_phone("+ ៨៥៥ ១២ – ៣៤៥ — ៦៧៨"))
        self.assertEqual("012 345 678", normalize_phone("០១២ ៣៤៥ ៦៧៨."))
        self.assertEqual("012 345 678/099 111 222", normalize_phone("០១២ ៣៤៥ ៦៧៨ / ០៩៩ ១១១ ២២២"))

    def test_normalize_id_number_cleans_digits_and_dash_spacing(self):
        self.assertEqual("012-345-678", normalize_id_number("០១២ – ៣៤៥ — ៦៧៨"))
        self.assertEqual("012345678", normalize_id_number(" ០១២៣៤៥៦៧៨, "))
        self.assertEqual("012/345678", normalize_id_number("០១២ / ៣៤៥៦៧៨"))

    def test_matches_permanent_address_and_bilingual_gender_label(self):
        words = [
            word("ឈ្មោះអ្នកដាក់ពាក្យ៖ លី សុភា", 5),
            word("ភេទ / Gender: ស្រី", 20),
            word("លេខទំនាក់ទំនង៖ ០១៧ ៨៨៨ ៩៩៩", 35),
            word("អាសយដ្ឋានអចិន្ត្រៃយ៍៖ បាត់ដំបង", 50),
        ]
        _, matches = read_form_page(words, 1, 100, 100)
        fields = form_analysis(matches, 1)["fields"]
        self.assertEqual("លី សុភា", fields["full_name_kh"]["value"])
        self.assertEqual("ស្រី", fields["sex"]["value"])
        self.assertEqual("017 888 999", fields["phone"]["value"])
        self.assertEqual("បាត់ដំបង", fields["address"]["value"])

    def test_supports_dash_and_equals_label_separators(self):
        words = [
            word("Name - Sok Dara", 10),
            word("Phone = 012 345 678", 30),
        ]
        _, matches = read_form_page(words, 1, 100, 100)
        fields = form_analysis(matches, 1)["fields"]
        self.assertEqual("Sok Dara", fields["full_name_kh"]["value"])
        self.assertEqual("012 345 678", fields["phone"]["value"])

    def test_matches_mobile_telephone_and_khmer_national_id_variants(self):
        words = [
            word("លេខអត្តសញ្ញាណប័ណ្ណសញ្ជាតិខ្មែរ៖ ០១២៣៤៥៦៧៨", 10),
            word("លេខទូរស័ព្ទដៃ៖ ០១៦ ២២២ ៣៣៣", 25),
        ]
        _, matches = read_form_page(words, 1, 100, 100)
        fields = form_analysis(matches, 1)["fields"]
        self.assertEqual("012345678", fields["id_number"]["value"])
        self.assertEqual("016 222 333", fields["phone"]["value"])

        _, eng_matches = read_form_page([word("NID: 098765432", 10), word("Mobile: 010 555 666", 25)], 1, 100, 100)
        eng_fields = form_analysis(eng_matches, 1)["fields"]
        self.assertEqual("098765432", eng_fields["id_number"]["value"])
        self.assertEqual("010 555 666", eng_fields["phone"]["value"])

    def test_matches_khmer_and_english_current_or_permanent_address_labels(self):
        _, kh_matches = read_form_page([word("អាសយដ្ឋានស្នាក់នៅ៖ ភ្នំពេញ", 10)], 1, 100, 100)
        self.assertEqual("ភ្នំពេញ", form_analysis(kh_matches, 1)["fields"]["address"]["value"])

        _, perm_matches = read_form_page([word("ទីលំនៅអចិន្ត្រៃយ៍៖ កណ្តាល", 10)], 1, 100, 100)
        self.assertEqual("កណ្តាល", form_analysis(perm_matches, 1)["fields"]["address"]["value"])

        _, eng_matches = read_form_page([word("Current address: Siem Reap", 10)], 1, 100, 100)
        self.assertEqual("Siem Reap", form_analysis(eng_matches, 1)["fields"]["address"]["value"])

    def test_matches_applicant_and_subject_name_label_variants(self):
        _, kh_matches = read_form_page([word("ឈ្មោះសាមីខ្លួន៖ ពេជ្រ សុវណ្ណ", 10)], 1, 100, 100)
        self.assertEqual("ពេជ្រ សុវណ្ណ", form_analysis(kh_matches, 1)["fields"]["full_name_kh"]["value"])

        _, eng_matches = read_form_page([word("Applicant name: Pich Sovann", 10)], 1, 100, 100)
        self.assertEqual("Pich Sovann", form_analysis(eng_matches, 1)["fields"]["full_name_kh"]["value"])

    def test_matches_short_khmer_and_english_birth_date_labels(self):
        _, kh_matches = read_form_page([word("ថ្ងៃកំណើត៖ ០១/០៥/២០០២", 10)], 1, 100, 100)
        self.assertEqual("2002-05-01", form_analysis(kh_matches, 1)["fields"]["dob"]["value"])

        _, eng_matches = read_form_page([word("Birth date: 01/05/2002", 10)], 1, 100, 100)
        self.assertEqual("2002-05-01", form_analysis(eng_matches, 1)["fields"]["dob"]["value"])
