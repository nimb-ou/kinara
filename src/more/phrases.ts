// Short useful sentences: to say (in letters you can read) and to show (in the script people read there).
export type Lang = "ml" | "kn" | "ta";
export const LANGS: { v: Lang; t: string; where: string }[] = [{ v: "ml", t: "Malayalam", where: "Kerala, Mahe" }, { v: "kn", t: "Kannada", where: "Karnataka" }, { v: "ta", t: "Tamil", where: "Tamil Nadu" }];
export interface Phrase { en: string; ml: [show: string, say: string]; kn: [string, string]; ta: [string, string] }
const p = (en: string, ml: [string, string], kn: [string, string], ta: [string, string]): Phrase => ({ en, ml, kn, ta });
export const PHRASES: { t: string; list: Phrase[] }[] = [
  { t: "A room", list: [
    p("Is there a room for tonight?", ["ഇന്ന് രാത്രി മുറി ഉണ്ടോ?", "innu raathri muri undo?"], ["ಇವತ್ತು ರಾತ್ರಿಗೆ ರೂಮ್ ಇದೆಯಾ?", "ivattu raatrige room ideyaa?"], ["இன்று இரவுக்கு அறை இருக்கா?", "indru iravukku arai irukkaa?"]),
    p("Only one person", ["ഒരാൾ മാത്രം", "oraal maathram"], ["ಒಬ್ಬರೇ", "obbare"], ["ஒருவர் மட்டும்", "oruvar mattum"]),
    p("How much for one night?", ["ഒരു രാത്രിക്ക് എത്ര രൂപ?", "oru raathrikku ethra roopa?"], ["ಒಂದು ರಾತ್ರಿಗೆ ಎಷ್ಟು?", "ondu raatrige eshtu?"], ["ஒரு இரவுக்கு எவ்வளவு?", "oru iravukku evvalavu?"]),
    p("Can I see the room?", ["മുറി കാണാമോ?", "muri kaanaamo?"], ["ರೂಮ್ ನೋಡಬಹುದಾ?", "room nodabahudaa?"], ["அறையை பார்க்கலாமா?", "araiyai paarkkalaamaa?"]),
    p("Can you reduce it a little?", ["കുറച്ച് കുറയ്ക്കാമോ?", "kurachu kuraykkaamo?"], ["ಸ್ವಲ್ಪ ಕಡಿಮೆ ಮಾಡಿ", "svalpa kadime maadi"], ["கொஞ்சம் குறைக்க முடியுமா?", "konjam kuraikka mudiyumaa?"]) ] },
  { t: "Getting around", list: [
    p("Where is the railway station?", ["റെയിൽവേ സ്റ്റേഷൻ എവിടെയാണ്?", "railway station evideyaanu?"], ["ರೈಲ್ವೆ ನಿಲ್ದಾಣ ಎಲ್ಲಿದೆ?", "railway nildaana ellide?"], ["ரயில் நிலையம் எங்கே?", "rayil nilaiyam engae?"]),
    p("Where is the bus stand?", ["ബസ് സ്റ്റാൻഡ് എവിടെയാണ്?", "bus stand evideyaanu?"], ["ಬಸ್ ನಿಲ್ದಾಣ ಎಲ್ಲಿದೆ?", "bus nildaana ellide?"], ["பஸ் ஸ்டாண்ட் எங்கே?", "bus stand engae?"]),
    p("Does this bus go to …?", ["ഈ ബസ് … പോകുമോ?", "ee bus … pokumo?"], ["ಈ ಬಸ್ … ಹೋಗುತ್ತಾ?", "ee bus … hoguttaa?"], ["இந்த பஸ் … போகுமா?", "indha bus … pogumaa?"]),
    p("Does this train stop at …?", ["ഈ ട്രെയിൻ … നിർത്തുമോ?", "ee train … nirthumo?"], ["ಈ ರೈಲು … ನಿಲ್ಲುತ್ತಾ?", "ee railu … nilluttaa?"], ["இந்த ரயில் … நிற்குமா?", "indha rayil … nirkumaa?"]),
    p("When is the next bus?", ["അടുത്ത ബസ് എപ്പോഴാണ്?", "adutha bus eppozhaanu?"], ["ಮುಂದಿನ ಬಸ್ ಯಾವಾಗ?", "mundina bus yaavaaga?"], ["அடுத்த பஸ் எப்போது?", "adutha bus eppodhu?"]),
    p("How much will it be?", ["എത്ര രൂപയാകും?", "ethra roopayaakum?"], ["ಎಷ್ಟಾಗುತ್ತೆ?", "eshtaagutte?"], ["எவ்வளவு ஆகும்?", "evvalavu aagum?"]),
    p("Stop here", ["ഇവിടെ നിർത്തൂ", "ivide nirthoo"], ["ಇಲ್ಲಿ ನಿಲ್ಲಿಸಿ", "illi nillisi"], ["இங்கே நிறுத்துங்க", "ingae niruthunga"]),
    p("Left / right / straight", ["ഇടത്തോട്ട് / വലത്തോട്ട് / നേരെ", "idathottu / valathottu / nere"], ["ಎಡಕ್ಕೆ / ಬಲಕ್ಕೆ / ನೇರ", "edakke / balakke / nera"], ["இடது / வலது / நேராக", "idadhu / valadhu / neraaga"]) ] },
  { t: "Food", list: [
    p("Water", ["വെള്ളം", "vellam"], ["ನೀರು", "neeru"], ["தண்ணீர்", "thanneer"]),
    p("Rice meal", ["ഊണ്", "oonu"], ["ಊಟ", "oota"], ["சாப்பாடு", "saappaadu"]),
    p("What is special today?", ["ഇന്ന് എന്താണ് സ്പെഷ്യൽ?", "innu enthaanu special?"], ["ಇವತ್ತು ಏನು ಸ್ಪೆಷಲ್?", "ivattu enu special?"], ["இன்று என்ன ஸ்பெஷல்?", "indru enna special?"]),
    p("Is this vegetarian?", ["ഇത് വെജിറ്റേറിയൻ ആണോ?", "ithu vegetarian aano?"], ["ಇದು ವೆಜಿಟೇರಿಯನ್ನಾ?", "idu vegetarian-naa?"], ["இது சைவமா?", "idhu saivamaa?"]),
    p("Less spicy", ["എരിവ് കുറച്ച് മതി", "erivu kurachu mathi"], ["ಖಾರ ಕಡಿಮೆ ಮಾಡಿ", "khaara kadime maadi"], ["காரம் குறைவாக", "kaaram kuraivaaga"]),
    p("The bill, please", ["ബിൽ തരൂ", "bill tharoo"], ["ಬಿಲ್ ಕೊಡಿ", "bill kodi"], ["பில் கொடுங்க", "bill kodunga"]) ] },
  { t: "Talking", list: [
    p("Hello", ["നമസ്കാരം", "namaskaram"], ["ನಮಸ್ಕಾರ", "namaskara"], ["வணக்கம்", "vanakkam"]),
    p("Thank you", ["നന്ദി", "nandi"], ["ಧನ್ಯವಾದ", "dhanyavaada"], ["நன்றி", "nandri"]),
    p("I do not know the language", ["എനിക്ക് മലയാളം അറിയില്ല", "enikku malayalam ariyilla"], ["ನನಗೆ ಕನ್ನಡ ಗೊತ್ತಿಲ್ಲ", "nanage kannada gottilla"], ["எனக்கு தமிழ் தெரியாது", "enakku thamizh theriyaadhu"]),
    p("Do you know Hindi or English?", ["ഹിന്ദിയോ ഇംഗ്ലീഷോ അറിയാമോ?", "hindiyo englisho ariyaamo?"], ["ಹಿಂದಿ ಅಥವಾ ಇಂಗ್ಲಿಷ್ ಗೊತ್ತಾ?", "hindi athavaa english gottaa?"], ["ஹிந்தி அல்லது ஆங்கிலம் தெரியுமா?", "hindi alladhu aangilam theriyumaa?"]),
    p("Yes / no", ["അതെ / അല്ല", "athe / alla"], ["ಹೌದು / ಇಲ್ಲ", "haudu / illa"], ["ஆமாம் / இல்லை", "aamaam / illai"]) ] },
  { t: "Help", list: [
    p("Is it safe to swim here?", ["ഇവിടെ നീന്താൻ സുരക്ഷിതമാണോ?", "ivide neenthaan surakshithamaano?"], ["ಇಲ್ಲಿ ಈಜಬಹುದಾ?", "illi eejabahudaa?"], ["இங்கே நீந்தலாமா?", "ingae neendhalaamaa?"]),
    p("Where is the toilet?", ["ടോയ്‌ലറ്റ് എവിടെയാണ്?", "toilet evideyaanu?"], ["ಟಾಯ್ಲೆಟ್ ಎಲ್ಲಿದೆ?", "toilet ellide?"], ["டாய்லெட் எங்கே?", "toilet engae?"]),
    p("I am lost", ["എനിക്ക് വഴി തെറ്റി", "enikku vazhi thetti"], ["ನನಗೆ ದಾರಿ ತಪ್ಪಿದೆ", "nanage daari tappide"], ["எனக்கு வழி தெரியலை", "enakku vazhi theriyalai"]),
    p("I need a doctor", ["എനിക്ക് ഡോക്ടറെ കാണണം", "enikku doctore kaananam"], ["ನನಗೆ ಡಾಕ್ಟರ್ ಬೇಕು", "nanage doctor beku"], ["எனக்கு டாக்டர் வேண்டும்", "enakku doctor vendum"]),
    p("Please help me", ["സഹായിക്കൂ", "sahaayikkoo"], ["ಸಹಾಯ ಮಾಡಿ", "sahaaya maadi"], ["உதவி செய்யுங்க", "udhavi seyyunga"]),
    p("Call the police", ["പോലീസിനെ വിളിക്കൂ", "policine vilikkoo"], ["ಪೊಲೀಸರನ್ನು ಕರೆಯಿರಿ", "policerannu kareyiri"], ["போலீஸை கூப்பிடுங்க", "policai kooppidunga"]) ] },
];
/** The language spoken where you are: by state of the nearest station, else Malayalam. */
export const langFor = (state?: string): Lang => (state === "Karnataka" ? "kn" : state === "Tamil Nadu" ? "ta" : "ml");
