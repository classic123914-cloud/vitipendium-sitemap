import unittest
from validate_sitemap import validate, REQUIRED

class TestCandidate(unittest.TestCase):
    def setUp(self):
        self.base = sorted(REQUIRED) + ['https://www.vitipendium.de/Portal:Oenologie'] + [f'https://www.vitipendium.de/Artikel_{i}' for i in range(10)]
    def status(self,urls):
        return {'urlCount':len(urls),'namespaces':{'0':len(urls)-1,'100':1}}
    def test_valid(self):
        self.assertEqual(validate(self.base,self.base,self.status(self.base)),len(self.base))
    def test_decline(self):
        candidate = sorted(REQUIRED) + ['https://www.vitipendium.de/Portal:Oenologie']
        with self.assertRaisesRegex(ValueError,'decline over 10%'):
            validate(self.base,candidate,self.status(candidate))
    def test_missing_essential(self):
        for required in REQUIRED:
            with self.subTest(required=required):
                candidate = [u for u in self.base if u != required]
                with self.assertRaisesRegex(ValueError,'Missing essential'):
                    validate(self.base,candidate,self.status(candidate))
    def test_duplicate(self):
        candidate = self.base + [self.base[0]]
        with self.assertRaisesRegex(ValueError,'Duplicate'):
            validate(self.base,candidate,self.status(candidate))
    def test_malformed(self):
        candidate = self.base + ['https://www.vitipendium.de/Https://example.org/file']
        with self.assertRaisesRegex(ValueError,'Unexpected candidate URL'):
            validate(self.base,candidate,self.status(candidate))
    def test_status(self):
        with self.assertRaisesRegex(ValueError,'Status counts'):
            validate(self.base,self.base,{'urlCount':1,'namespaces':{'0':1}})

if __name__ == '__main__':
    unittest.main()
