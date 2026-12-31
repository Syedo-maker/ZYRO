/** Suggested while typing a city in Pakistan; any other name can be typed too. */
export const PAKISTANI_CITIES = [
  'Abbottabad', 'Attock', 'Bahawalnagar', 'Bahawalpur', 'Bannu', 'Bhakkar', 'Burewala', 'Chakwal', 'Chaman', 'Charsadda', 'Chiniot', 'Chishtian', 'Dadu', 'Daska',
  'Dera Ghazi Khan', 'Dera Ismail Khan', 'Faisalabad', 'Gilgit', 'Gojra', 'Gujranwala', 'Gujrat', 'Gwadar', 'Hafizabad', 'Haripur', 'Hyderabad', 'Islamabad', 'Jacobabad',
  'Jaranwala', 'Jhang', 'Jhelum', 'Kamoke', 'Karachi', 'Kasur', 'Khairpur', 'Khanewal', 'Khanpur', 'Khushab', 'Khuzdar', 'Kohat', 'Kot Addu', 'Lahore', 'Larkana', 'Layyah',
  'Lodhran', 'Mandi Bahauddin', 'Mansehra', 'Mardan', 'Mianwali', 'Mingora', 'Mirpur', 'Mirpur Khas', 'Multan', 'Muridke', 'Murree', 'Muzaffarabad', 'Muzaffargarh', 'Narowal',
  'Nawabshah', 'Nowshera', 'Okara', 'Pakpattan', 'Peshawar', 'Quetta', 'Rahim Yar Khan', 'Rawalpindi', 'Sadiqabad', 'Sahiwal', 'Sargodha', 'Shahdadkot', 'Sheikhupura',
  'Shikarpur', 'Sialkot', 'Sibi', 'Skardu', 'Sukkur', 'Swabi', 'Swat', 'Tando Adam', 'Tando Allahyar', 'Taxila', 'Toba Tek Singh', 'Turbat', 'Vehari', 'Wah Cantt', 'Wazirabad', 'Zhob',
]

const CODES =
  'AE AF AL AM AR AT AU AZ BA BD BE BG BH BN BR BT BW BY CA CH CI CL CM CN CO CR CY CZ DE DK DO DZ EC EE EG ES ET FI FJ FR GB GE GH GR GT HK HN HR HU ID IE IL IN IQ IS IT JM JO JP KE KG KH KR KW KZ LA LB LK LT LU LV MA MD ME MG MK MM MN MO MT MU MV MW MX MY MZ NA NG NI NL NO NP NZ OM PA PE PH PK PL PS PT PY QA RO RS RU RW SA SE SG SI SK SN SV TH TJ TM TN TR TT TW TZ UA UG US UY UZ VE VN YE ZA ZM ZW'

let list: { code: string; name: string }[] | null = null
/** Countries by name, in alphabetical order. */
export function countries() {
  if (list) return list
  const names = new Intl.DisplayNames(['en'], { type: 'region' })
  list = CODES.split(' ').map((code) => ({ code, name: names.of(code) ?? code })).sort((a, b) => a.name.localeCompare(b.name))
  return list
}

const HOME: Record<string, string> = { PKR: 'PK', USD: 'US', GBP: 'GB', INR: 'IN', AED: 'AE', SAR: 'SA', BDT: 'BD', CAD: 'CA', AUD: 'AU', EUR: 'DE' }
/** Where a shop selling in this currency most likely delivers. */
export const homeCountry = (currency: string) => HOME[currency] ?? 'PK'
