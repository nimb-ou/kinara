# One file per town: content/guide/<id>.json

For someone who arrives by ordinary train with a backpack and no booking, on any day of the year.
Plain, exact sentences. No marketing words, no "hidden gem", no quotes copied from reviews.
Leave a field out when no page you read supports it. Never guess a phone number, price, time or distance.

```json
{
 "id": "marari",
 "tagline": "Quiet fishing beach with palms",                      // up to 8 words
 "about": "Two to four sentences: what it is like, who enjoys it, what it is not.",
 "known_for": ["Long clean beach", "Coir villages", "Village cycling"],     // 3 to 6
 "arrive": [ {"station": "MAKM", "km": 3, "text": "Auto to the beach takes about 10 minutes.", "src": "https://..."} ],
 "around": [ "How buses, ferries, autos, cycle or scooter hire work here. One fact per line." ],
 "do":   [ {"name": "", "kind": "kayak|cycle|surf|walk|boat|swim|see|craft|food|yoga|dive|festival", "text": "", "phone": "", "price": "", "hours": "", "lat": 0, "lon": 0, "src": ""} ],
 "eat":  [ {"name": "", "text": "what to order, what it is like", "price": "", "phone": "", "veg": "veg|both|nonveg", "lat": 0, "lon": 0, "src": ""} ],
 "drink":[ {"name": "", "kind": "bar|toddy|beer", "text": "", "phone": "", "lat": 0, "lon": 0, "src": ""} ],
 "stay": [ {"name": "", "kind": "homestay|hotel|resort|hostel|houseboat|camp", "price": "₹1,500 to 2,500", "band": "low|mid|high", "phone": "", "web": "", "text": "2 or 3 sentences: setting, rooms, hosts, who it suits", "good": ["short"], "watch": ["short"], "lat": 0, "lon": 0, "src": ""} ],
 "beaches": [ {"name": "", "text": "", "swim": "ok|care|no", "lat": 0, "lon": 0} ],
 "tips": [ "Useful on any day: tides and currents, last bus or ferry, cash, dress at temples, monsoon months, yearly festival and its month." ],
 "src": ["https://..."]
}
```

- `price` and `band` are welcome but NOT required: a good stay with a phone number and no known price belongs in the list (leave both out; the app then says "ask the price"). `band` is the usual price of a double room for one night outside peak weeks: low under ₹1,200, mid ₹1,200 to ₹3,000, high ₹3,000 to ₹7,000. A price seen in dollars on a booking site is enough to choose the band (₹90 to the dollar); then give `band` and leave `price` out. Skip places that are clearly dearer than ₹7,000.
- 5 to 8 stays, spread over the bands that exist there; at least two you can simply phone. 3 to 6 things to do. 3 to 5 places to eat. 1 to 3 places to drink if there are any (legal bars, beer parlours, licensed toddy shops).
- Dates: nothing tied to one year. A yearly event names its month.
- Phone numbers: 10 digits, no spaces. Take them from the place's own site, Kerala Tourism, or the candidates file.
