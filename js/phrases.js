// Words that help on the road, in the language of the place you are in, chosen by the state or
// country of each leg. Native script, how to say it, and a "Hear it" link to Google Translate,
// which also lets you check a phrase. English stays the fallback where it is widely spoken.

// Phrase keys, in the order a traveller needs them.
export const KEYS = [
  ['hello', 'Hello'], ['thanks', 'Thank you'], ['excuse', 'Excuse me'], ['much', 'How much is this?'],
  ['less', 'A little less, please'], ['toilet', 'Where is the toilet?'], ['water', 'Water, please'],
  ['spicy', 'Not too spicy, please'], ['veg', 'I am vegetarian'], ['take', 'Please take me here'],
  ['tasty', 'Delicious!'], ['bill', 'The bill, please'], ['help', 'Help!'], ['yesno', 'Yes / No']
];

// [native script, how to say it]
const L = {
  hi: { name: 'Hindi', tl: 'hi', p: {
    hello: ['नमस्ते', 'Namaste'], thanks: ['धन्यवाद / शुक्रिया', 'Dhanyavaad / Shukriya'], excuse: ['सुनिए', 'Suniye'], much: ['यह कितने का है?', 'Yeh kitne ka hai?'],
    less: ['थोड़ा कम कीजिए', 'Thoda kam kijiye'], toilet: ['टॉयलेट कहाँ है?', 'Toilet kahaan hai?'], water: ['पानी दीजिए', 'Paani dijiye'],
    spicy: ['ज़्यादा तीखा नहीं', 'Zyaada teekha nahin'], veg: ['मैं शाकाहारी हूँ', 'Main shaakaahaari hoon'], take: ['मुझे यहाँ जाना है', 'Mujhe yahaan jaana hai'],
    tasty: ['बहुत स्वादिष्ट!', 'Bahut swaadisht!'], bill: ['बिल दीजिए', 'Bill dijiye'], help: ['बचाओ!', 'Bachaao!'], yesno: ['हाँ / नहीं', 'Haan / Nahin'],
    jain: ['प्याज़ और लहसुन नहीं', 'Pyaaz aur lahsun nahin'], nonveg: ['नॉन-वेज मिलेगा?', 'Non-veg milega?'] } },
  ta: { name: 'Tamil', tl: 'ta', p: {
    hello: ['வணக்கம்', 'Vanakkam'], thanks: ['நன்றி', 'Nandri'], much: ['இது எவ்வளவு?', 'Idhu evvalavu?'], less: ['கொஞ்சம் குறைங்க', 'Konjam kuraiṅga'],
    toilet: ['கழிப்பறை எங்கே?', 'Kazhipparai enge?'], water: ['தண்ணீர் கொடுங்கள்', 'Thanneer kodungal'], spicy: ['காரம் குறைவாக', 'Kaaram kuraivaaga'],
    veg: ['நான் சைவம்', 'Naan saivam'], take: ['இங்கே போகணும்', 'Inge poganum'], tasty: ['ரொம்ப சுவையா இருக்கு!', 'Romba suvaiyaa irukku!'],
    bill: ['பில் கொடுங்க', 'Bill kodunga'], help: ['உதவி!', 'Udhavi!'], yesno: ['ஆமாம் / இல்லை', 'Aamaam / Illai'] } },
  kn: { name: 'Kannada', tl: 'kn', p: {
    hello: ['ನಮಸ್ಕಾರ', 'Namaskaara'], thanks: ['ಧನ್ಯವಾದ', 'Dhanyavaada'], much: ['ಇದು ಎಷ್ಟು?', 'Idu eshtu?'], less: ['ಸ್ವಲ್ಪ ಕಡಿಮೆ ಮಾಡಿ', 'Swalpa kadime maadi'],
    toilet: ['ಶೌಚಾಲಯ ಎಲ್ಲಿದೆ?', 'Shauchaalaya ellide?'], water: ['ನೀರು ಕೊಡಿ', 'Neeru kodi'], spicy: ['ಖಾರ ಕಡಿಮೆ', 'Khaara kadime'],
    veg: ['ನಾನು ಸಸ್ಯಾಹಾರಿ', 'Naanu sasyaahaari'], take: ['ಇಲ್ಲಿಗೆ ಹೋಗಬೇಕು', 'Illige hogabeku'], tasty: ['ತುಂಬಾ ರುಚಿಯಾಗಿದೆ!', 'Tumba ruchiyaagide!'],
    bill: ['ಬಿಲ್ ಕೊಡಿ', 'Bill kodi'], help: ['ಸಹಾಯ ಮಾಡಿ!', 'Sahaaya maadi!'], yesno: ['ಹೌದು / ಇಲ್ಲ', 'Haudu / Illa'] } },
  te: { name: 'Telugu', tl: 'te', p: {
    hello: ['నమస్కారం', 'Namaskaaram'], thanks: ['ధన్యవాదాలు', 'Dhanyavaadaalu'], much: ['ఇది ఎంత?', 'Idi enta?'], less: ['కొంచెం తగ్గించండి', 'Konchem thagginchandi'],
    toilet: ['టాయిలెట్ ఎక్కడ ఉంది?', 'Toilet ekkada undi?'], water: ['నీళ్ళు ఇవ్వండి', 'Neellu ivvandi'], spicy: ['కారం తక్కువ', 'Kaaram takkuva'],
    veg: ['నేను శాకాహారిని', 'Nenu shaakaahaarini'], take: ['ఇక్కడికి వెళ్ళాలి', 'Ikkadiki vellaali'], tasty: ['చాలా రుచిగా ఉంది!', 'Chaala ruchigaa undi!'],
    bill: ['బిల్ ఇవ్వండి', 'Bill ivvandi'], help: ['సహాయం!', 'Sahaayam!'], yesno: ['అవును / కాదు', 'Avunu / Kaadu'] } },
  ml: { name: 'Malayalam', tl: 'ml', p: {
    hello: ['നമസ്കാരം', 'Namaskaaram'], thanks: ['നന്ദി', 'Nanni'], much: ['ഇതിന് എത്രയാണ്?', 'Ithinu ethrayaanu?'], less: ['കുറച്ച് കുറയ്ക്കാമോ?', 'Kurachu kuraykkaamo?'],
    toilet: ['ടോയ്‌ലറ്റ് എവിടെയാണ്?', 'Toilet evideyaanu?'], water: ['വെള്ളം തരൂ', 'Vellam tharoo'], spicy: ['എരിവ് കുറച്ച്', 'Erivu kurachu'],
    veg: ['ഞാൻ വെജിറ്റേറിയൻ ആണ്', 'Njaan vegetarian aanu'], take: ['എനിക്ക് ഇവിടെ പോകണം', 'Enikku ivide pokanam'], tasty: ['നല്ല രുചി!', 'Nalla ruchi!'],
    bill: ['ബിൽ തരൂ', 'Bill tharoo'], help: ['സഹായിക്കൂ!', 'Sahaayikkoo!'], yesno: ['അതെ / ഇല്ല', 'Athe / Illa'] } },
  bn: { name: 'Bengali', tl: 'bn', p: {
    hello: ['নমস্কার', 'Nomoshkar'], thanks: ['ধন্যবাদ', 'Dhonnobad'], much: ['এটা কত?', 'Eta koto?'], less: ['একটু কম করুন', 'Ektu kom korun'],
    toilet: ['টয়লেট কোথায়?', 'Toilet kothay?'], water: ['জল দিন', 'Jol din'], spicy: ['ঝাল কম', 'Jhal kom'], veg: ['আমি নিরামিষ খাই', 'Ami niramish khai'],
    take: ['এখানে যাব', 'Ekhane jabo'], tasty: ['খুব সুস্বাদু!', 'Khub susvadu!'], bill: ['বিলটা দিন', 'Billta din'], help: ['বাঁচাও!', 'Banchao!'], yesno: ['হ্যাঁ / না', 'Hyan / Na'] } },
  mr: { name: 'Marathi', tl: 'mr', p: {
    hello: ['नमस्कार', 'Namaskaar'], thanks: ['धन्यवाद', 'Dhanyavaad'], much: ['हे किती आहे?', 'He kiti aahe?'], less: ['थोडं कमी करा', 'Thoda kami kara'],
    toilet: ['शौचालय कुठे आहे?', 'Shauchaalay kuthe aahe?'], water: ['पाणी द्या', 'Paani dya'], spicy: ['कमी तिखट', 'Kami tikhat'], veg: ['मी शाकाहारी आहे', 'Mee shaakaahaari aahe'],
    take: ['मला इथे जायचं आहे', 'Mala ithe jaaycha aahe'], tasty: ['खूप छान चव!', 'Khoop chhaan chav!'], bill: ['बिल द्या', 'Bill dya'], help: ['मदत करा!', 'Madat kara!'], yesno: ['हो / नाही', 'Ho / Naahi'] } },
  gu: { name: 'Gujarati', tl: 'gu', p: {
    hello: ['કેમ છો', 'Kem chho'], thanks: ['આભાર', 'Aabhaar'], much: ['આ કેટલાનું છે?', 'Aa ketlaanu chhe?'], less: ['થોડું ઓછું કરો', 'Thodu ochhu karo'],
    toilet: ['શૌચાલય ક્યાં છે?', 'Shauchaalay kyaan chhe?'], water: ['પાણી આપો', 'Paani aapo'], spicy: ['ઓછું તીખું', 'Ochhu teekhu'], veg: ['હું શાકાહારી છું', 'Hu shaakaahaari chhu'],
    take: ['મારે અહીં જવું છે', 'Maare ahin javu chhe'], tasty: ['ખૂબ સરસ!', 'Khoob saras!'], bill: ['બિલ આપો', 'Bill aapo'], help: ['મદદ કરો!', 'Madad karo!'], yesno: ['હા / ના', 'Haa / Naa'] } },
  pa: { name: 'Punjabi', tl: 'pa', p: {
    hello: ['ਸਤ ਸ੍ਰੀ ਅਕਾਲ', 'Sat Sri Akal'], thanks: ['ਧੰਨਵਾਦ', 'Dhannvaad'], much: ['ਇਹ ਕਿੰਨੇ ਦਾ ਹੈ?', 'Eh kinne da hai?'], less: ['ਥੋੜ੍ਹਾ ਘੱਟ ਕਰੋ', 'Thoda ghatt karo'],
    toilet: ['ਟੌਇਲਟ ਕਿੱਥੇ ਹੈ?', 'Toilet kitthe hai?'], water: ['ਪਾਣੀ ਦਿਓ', 'Paani deo'], spicy: ['ਘੱਟ ਮਿਰਚ', 'Ghatt mirch'], veg: ['ਮੈਂ ਸ਼ਾਕਾਹਾਰੀ ਹਾਂ', 'Main shaakaahaari haan'],
    take: ['ਮੈਂ ਇੱਥੇ ਜਾਣਾ ਹੈ', 'Main itthe jaana hai'], tasty: ['ਬਹੁਤ ਸੁਆਦ!', 'Bahut suaad!'], bill: ['ਬਿੱਲ ਦਿਓ', 'Bill deo'], help: ['ਮਦਦ ਕਰੋ!', 'Madad karo!'], yesno: ['ਹਾਂ / ਨਹੀਂ', 'Haan / Nahin'] } },
  ne: { name: 'Nepali', tl: 'ne', p: {
    hello: ['नमस्ते', 'Namaste'], thanks: ['धन्यवाद', 'Dhanyabaad'], much: ['यो कति हो?', 'Yo kati ho?'], less: ['अलि कम गर्नुस्', 'Ali kam garnus'],
    toilet: ['शौचालय कहाँ छ?', 'Shauchaalaya kahaan chha?'], water: ['पानी दिनुस्', 'Paani dinus'], spicy: ['पिरो कम', 'Piro kam'], veg: ['म शाकाहारी हुँ', 'Ma shaakaahaari hun'],
    take: ['मलाई यहाँ जानु छ', 'Malaai yahaan jaanu chha'], tasty: ['धेरै मीठो!', 'Dherai mitho!'], bill: ['बिल दिनुस्', 'Bill dinus'], help: ['मद्दत गर्नुस्!', 'Maddat garnus!'], yesno: ['हो / होइन', 'Ho / Hoina'] } },
  fr: { name: 'French', tl: 'fr', p: {
    hello: ['Bonjour', 'bon-ZHOOR'], thanks: ['Merci', 'mair-SEE'], excuse: ['Excusez-moi', 'ex-kew-ZAY mwah'], much: ['C\'est combien ?', 'say kom-BYAN'],
    toilet: ['Où sont les toilettes ?', 'oo son lay twa-LET'], water: ['De l\'eau, s\'il vous plaît', 'duh LOH, seel voo PLAY'], spicy: ['Pas trop épicé, s\'il vous plaît', 'pah troh ay-pee-SAY'],
    veg: ['Je suis végétarien(ne)', 'zhuh swee vay-zhay-ta-RYAN'], take: ['Emmenez-moi ici, s\'il vous plaît', 'om-NAY mwah ee-SEE'], tasty: ['C\'est délicieux !', 'say day-lee-SYUH'],
    bill: ['L\'addition, s\'il vous plaît', 'la-dee-SYON'], help: ['Au secours !', 'oh suh-KOOR'], yesno: ['Oui / Non', 'wee / non'] } },
  es: { name: 'Spanish', tl: 'es', p: {
    hello: ['Hola', 'OH-la'], thanks: ['Gracias', 'GRAH-syas'], excuse: ['Perdón', 'pair-DON'], much: ['¿Cuánto cuesta?', 'KWAN-toh KWES-ta'], less: ['¿Un poco menos?', 'oon POH-ko MEH-nos'],
    toilet: ['¿Dónde está el baño?', 'DON-deh es-TA el BAN-yo'], water: ['Agua, por favor', 'AH-gwa por fa-VOR'], spicy: ['No muy picante, por favor', 'no mooy pee-KAN-teh'],
    veg: ['Soy vegetariano / vegetariana', 'soy veh-heh-ta-RYA-no'], take: ['Lléveme aquí, por favor', 'YEH-veh-meh ah-KEE'], tasty: ['¡Delicioso!', 'deh-lee-SYO-so'],
    bill: ['La cuenta, por favor', 'la KWEN-ta'], help: ['¡Ayuda!', 'ah-YOO-da'], yesno: ['Sí / No', 'see / no'] } },
  it: { name: 'Italian', tl: 'it', p: {
    hello: ['Buongiorno', 'bwon-JOR-no'], thanks: ['Grazie', 'GRAHT-see-eh'], excuse: ['Mi scusi', 'mee SKOO-zee'], much: ['Quanto costa?', 'KWAN-toh KOS-ta'],
    toilet: ['Dov\'è il bagno?', 'doh-VEH eel BAN-yo'], water: ['Acqua, per favore', 'AH-kwa pair fa-VOH-reh'], spicy: ['Non troppo piccante, per favore', 'non TROP-po pee-KAN-teh'],
    veg: ['Sono vegetariano / vegetariana', 'SO-no veh-jeh-ta-RYA-no'], take: ['Mi porti qui, per favore', 'mee POR-tee kwee'], tasty: ['Buonissimo!', 'bwo-NEE-see-mo'],
    bill: ['Il conto, per favore', 'eel KON-toh'], help: ['Aiuto!', 'ah-YOO-toh'], yesno: ['Sì / No', 'see / no'] } },
  de: { name: 'German', tl: 'de', p: {
    hello: ['Guten Tag', 'GOO-ten tahk'], thanks: ['Danke', 'DAHN-keh'], excuse: ['Entschuldigung', 'ent-SHOOL-dee-goong'], much: ['Wie viel kostet das?', 'vee feel KOS-tet dahs'],
    toilet: ['Wo ist die Toilette?', 'voh ist dee toy-LET-teh'], water: ['Wasser, bitte', 'VAH-ser BIT-teh'], spicy: ['Nicht zu scharf, bitte', 'nikht tsoo sharf'],
    veg: ['Ich bin Vegetarier(in)', 'ikh bin veh-geh-TAH-ree-er'], take: ['Bitte bringen Sie mich hierhin', 'BIT-teh BRING-en zee mikh HEER-hin'], tasty: ['Sehr lecker!', 'zair LEK-er'],
    bill: ['Die Rechnung, bitte', 'dee REKH-noong'], help: ['Hilfe!', 'HIL-feh'], yesno: ['Ja / Nein', 'yah / nine'] } },
  pt: { name: 'Portuguese', tl: 'pt', p: {
    hello: ['Olá', 'oh-LAH'], thanks: ['Obrigado / Obrigada', 'oh-bree-GAH-doo'], excuse: ['Com licença', 'kong lee-SEN-sa'], much: ['Quanto custa?', 'KWAN-too KOOS-ta'],
    toilet: ['Onde fica a casa de banho? (Brazil: o banheiro)', 'ON-deh FEE-ka a KA-za deh BAN-yo'], water: ['Água, por favor', 'AH-gwa poor fa-VOR'], spicy: ['Não muito picante, por favor', 'nowng MWEEN-too pee-KAN-teh'],
    veg: ['Sou vegetariano / vegetariana', 'soh veh-zheh-ta-RYA-noo'], take: ['Leve-me aqui, por favor', 'LEH-veh-meh a-KEE'], tasty: ['Delicioso!', 'deh-lee-see-OH-zoo'],
    bill: ['A conta, por favor', 'a KON-ta'], help: ['Socorro!', 'soh-KOH-hoo'], yesno: ['Sim / Não', 'seeng / nowng'] } },
  ja: { name: 'Japanese', tl: 'ja', p: {
    hello: ['こんにちは', 'Konnichiwa'], thanks: ['ありがとうございます', 'Arigatou gozaimasu'], excuse: ['すみません', 'Sumimasen'], much: ['いくらですか？', 'Ikura desu ka?'],
    toilet: ['トイレはどこですか？', 'Toire wa doko desu ka?'], water: ['お水をください', 'Omizu o kudasai'], spicy: ['辛くしないでください', 'Karaku shinaide kudasai'],
    veg: ['私はベジタリアンです', 'Watashi wa bejitarian desu'], take: ['ここに行ってください', 'Koko ni itte kudasai'], tasty: ['おいしい！', 'Oishii!'],
    bill: ['お会計をお願いします', 'Okaikei o onegaishimasu'], help: ['助けて！', 'Tasukete!'], yesno: ['はい / いいえ', 'Hai / Iie'] } },
  th: { name: 'Thai', tl: 'th', p: {
    hello: ['สวัสดี ครับ / ค่ะ', 'Sawasdee khrap (men) / kha (women)'], thanks: ['ขอบคุณ ครับ / ค่ะ', 'Khop khun khrap / kha'], excuse: ['ขอโทษ', 'Kho thot'], much: ['เท่าไหร่', 'Tao rai?'],
    less: ['ลดได้ไหม', 'Lot dai mai?'], toilet: ['ห้องน้ำอยู่ที่ไหน', 'Hong nam yu tee nai?'], water: ['ขอน้ำเปล่า', 'Kho nam plao'], spicy: ['ไม่เผ็ด', 'Mai phet'],
    veg: ['กินมังสวิรัติ', 'Gin mangsawirat'], take: ['ไปที่นี่', 'Pai tee nee'], tasty: ['อร่อย!', 'Aroi!'], bill: ['เช็คบิล', 'Check bin'], help: ['ช่วยด้วย!', 'Chuay duay!'], yesno: ['ใช่ / ไม่ใช่', 'Chai / Mai chai'] } },
  id: { name: 'Indonesian', tl: 'id', p: {
    hello: ['Halo / Selamat pagi', 'HA-lo / se-LA-mat PA-gee'], thanks: ['Terima kasih', 'te-REE-ma KA-see'], excuse: ['Permisi', 'per-MEE-see'], much: ['Berapa harganya?', 'be-RA-pa har-GA-nya'],
    less: ['Boleh kurang?', 'BO-leh KOO-rang'], toilet: ['Toilet di mana?', 'toy-LET dee MA-na'], water: ['Minta air putih', 'MIN-ta a-EER POO-tee'], spicy: ['Jangan terlalu pedas', 'JA-ngan ter-LA-loo pe-DAS'],
    veg: ['Saya vegetarian', 'SA-ya ve-ge-TA-ree-an'], take: ['Tolong antar ke sini', 'TO-long AN-tar ke SEE-nee'], tasty: ['Enak sekali!', 'E-nak se-KA-lee'],
    bill: ['Minta bon', 'MIN-ta bon'], help: ['Tolong!', 'TO-long'], yesno: ['Ya / Tidak', 'ya / TEE-dak'] } },
  ms: { name: 'Malay', tl: 'ms', p: {
    hello: ['Helo / Selamat pagi', 'HE-lo'], thanks: ['Terima kasih', 'te-REE-ma KA-seh'], excuse: ['Tumpang tanya', 'TOOM-pang TA-nya'], much: ['Berapa harga ini?', 'be-RA-pa HAR-ga EE-nee'],
    toilet: ['Tandas di mana?', 'TAN-das dee MA-na'], water: ['Air kosong, ya', 'a-EER KO-song'], spicy: ['Kurang pedas', 'KOO-rang pe-DAS'], veg: ['Saya vegetarian', 'SA-ya ve-ge-TA-ree-an'],
    take: ['Tolong bawa saya ke sini', 'TO-long BA-wa SA-ya ke SEE-nee'], tasty: ['Sedap!', 'se-DAP'], bill: ['Kira, ya', 'KEE-ra'], help: ['Tolong!', 'TO-long'], yesno: ['Ya / Tidak', 'ya / TEE-dak'] } },
  zh: { name: 'Mandarin', tl: 'zh-CN', p: {
    hello: ['你好', 'Nǐ hǎo'], thanks: ['谢谢', 'Xièxie'], excuse: ['不好意思', 'Bù hǎo yìsi'], much: ['多少钱？', 'Duōshao qián?'], less: ['便宜一点', 'Piányi yìdiǎn'],
    toilet: ['厕所在哪里？', 'Cèsuǒ zài nǎlǐ?'], water: ['请给我水', 'Qǐng gěi wǒ shuǐ'], spicy: ['不要太辣', 'Bú yào tài là'], veg: ['我吃素', 'Wǒ chī sù'],
    take: ['请带我去这里', 'Qǐng dài wǒ qù zhèlǐ'], tasty: ['好吃！', 'Hǎochī!'], bill: ['买单', 'Mǎidān'], help: ['救命！', 'Jiùmìng!'], yesno: ['是 / 不是', 'Shì / Bú shì'] } },
  ko: { name: 'Korean', tl: 'ko', p: {
    hello: ['안녕하세요', 'Annyeonghaseyo'], thanks: ['감사합니다', 'Gamsahamnida'], excuse: ['저기요', 'Jeogiyo'], much: ['얼마예요?', 'Eolmayeyo?'],
    toilet: ['화장실 어디예요?', 'Hwajangsil eodiyeyo?'], water: ['물 주세요', 'Mul juseyo'], spicy: ['안 맵게 해 주세요', 'An maepge hae juseyo'], veg: ['저는 채식주의자예요', 'Jeoneun chaesikjuuijayeyo'],
    take: ['여기로 가 주세요', 'Yeogiro ga juseyo'], tasty: ['맛있어요!', 'Masisseoyo!'], bill: ['계산서 주세요', 'Gyesanseo juseyo'], help: ['도와주세요!', 'Dowajuseyo!'], yesno: ['네 / 아니요', 'Ne / Aniyo'] } },
  ar: { name: 'Arabic', tl: 'ar', p: {
    hello: ['مرحبا', 'Marhaba'], thanks: ['شكرا', 'Shukran'], excuse: ['لو سمحت', 'Law samaht'], much: ['بكم هذا؟', 'Bikam hatha?'],
    toilet: ['أين الحمام؟', 'Ayna al hammam?'], water: ['ماء من فضلك', 'Maa min fadlak'], spicy: ['ليس حارا من فضلك', 'Laysa harran min fadlak'], veg: ['أنا نباتي', 'Ana nabati'],
    take: ['خذني إلى هنا من فضلك', 'Khudhni ila huna min fadlak'], tasty: ['لذيذ!', 'Lazeez!'], bill: ['الحساب من فضلك', 'Al hisab min fadlak'], help: ['النجدة!', 'An najda!'], yesno: ['نعم / لا', 'Naam / La'] } },
  tr: { name: 'Turkish', tl: 'tr', p: {
    hello: ['Merhaba', 'MER-ha-ba'], thanks: ['Teşekkür ederim', 'te-shek-KOOR e-de-RIM'], excuse: ['Affedersiniz', 'af-fe-DER-si-niz'], much: ['Bu ne kadar?', 'boo neh ka-DAR'],
    toilet: ['Tuvalet nerede?', 'too-va-LET ne-re-DEH'], water: ['Su, lütfen', 'soo LOOT-fen'], spicy: ['Çok acı olmasın, lütfen', 'chok a-JUH ol-ma-SUN'], veg: ['Vejetaryenim', 've-zhe-tar-YE-nim'],
    take: ['Beni buraya götürün, lütfen', 'BE-ni BOO-ra-ya gu-tu-RUN'], tasty: ['Çok lezzetli!', 'chok lez-ZET-li'], bill: ['Hesap, lütfen', 'he-SAP'], help: ['İmdat!', 'im-DAT'], yesno: ['Evet / Hayır', 'e-VET / HA-yur'] } },
  el: { name: 'Greek', tl: 'el', p: {
    hello: ['Γεια σας', 'Yia sas'], thanks: ['Ευχαριστώ', 'Efharistó'], excuse: ['Συγγνώμη', 'Signómi'], much: ['Πόσο κάνει;', 'Póso káni?'],
    toilet: ['Πού είναι η τουαλέτα;', 'Pou íne i toualéta?'], water: ['Νερό, παρακαλώ', 'Neró, parakaló'], spicy: ['Όχι πολύ καυτερό', 'Óhi polí kafteró'], veg: ['Είμαι χορτοφάγος', 'Íme hortofágos'],
    take: ['Πάρτε με εδώ, παρακαλώ', 'Párte me edó, parakaló'], tasty: ['Πολύ νόστιμο!', 'Polí nóstimo!'], bill: ['Τον λογαριασμό, παρακαλώ', 'Ton logariazmó, parakaló'], help: ['Βοήθεια!', 'Voíthia!'], yesno: ['Ναι / Όχι', 'Ne / Óhi'] } },
  vi: { name: 'Vietnamese', tl: 'vi', p: {
    hello: ['Xin chào', 'sin chow'], thanks: ['Cảm ơn', 'gahm un'], excuse: ['Xin lỗi', 'sin loy'], much: ['Bao nhiêu tiền?', 'bow nyew tee-en'], less: ['Bớt được không?', 'but duoc khong'],
    toilet: ['Nhà vệ sinh ở đâu?', 'nya vay sin uh dow'], water: ['Cho tôi nước', 'cho toy nuoc'], spicy: ['Đừng cay quá', 'dung kai kwa'], veg: ['Tôi ăn chay', 'toy an chai'],
    take: ['Đưa tôi đến đây', 'dua toy den day'], tasty: ['Ngon quá!', 'ngon kwa'], bill: ['Tính tiền', 'tin tee-en'], help: ['Cứu tôi với!', 'kew toy voy'], yesno: ['Vâng / Không', 'vung / khom'] } },
  si: { name: 'Sinhala', tl: 'si', p: {
    hello: ['ආයුබෝවන්', 'Ayubowan'], thanks: ['ස්තූතියි', 'Sthuthiyi'], much: ['මේක කීයද?', 'Meeka keeyada?'], toilet: ['වැසිකිළිය කොහෙද?', 'Wesikiliya koheda?'],
    water: ['වතුර දෙන්න', 'Wathura denna'], tasty: ['හරි රසයි!', 'Hari rasai!'], yesno: ['ඔව් / නැහැ', 'Ow / Naha'] } }
};

// Indian states and union territories to the language people use with visitors, with a local greeting.
const STATE = {
  rajasthan: ['hi', 'Khamma ghani (खम्मा घणी) is the warm Rajasthani hello.'], delhi: ['hi'], 'uttar pradesh': ['hi'], 'madhya pradesh': ['hi'], bihar: ['hi'],
  jharkhand: ['hi'], haryana: ['hi'], uttarakhand: ['hi'], 'himachal pradesh': ['hi'], chhattisgarh: ['hi'], chandigarh: ['hi'],
  'jammu and kashmir': ['hi', 'Urdu and Kashmiri are spoken too; Hindi is understood.'], ladakh: ['hi', 'Julley is hello, thank you and goodbye in Ladakh.'],
  punjab: ['pa'], gujarat: ['gu'], maharashtra: ['mr'], goa: ['hi', 'Konkani is the local language: Dev borem korum means thank you. English is widely spoken.'],
  karnataka: ['kn'], 'tamil nadu': ['ta'], puducherry: ['ta', 'French and English are also used in Puducherry.'], kerala: ['ml'], lakshadweep: ['ml'],
  'andhra pradesh': ['te'], telangana: ['te', 'Urdu and Hindi are widely understood in Hyderabad.'], 'west bengal': ['bn'], tripura: ['bn'],
  odisha: ['hi', 'Odia is the local language: Namaskar and Dhanyabad work.'], assam: ['hi', 'Assamese is the local language: Nomoskar is hello, Dhonyobad is thank you.'],
  sikkim: ['ne'], meghalaya: ['hi', 'English is widely spoken; Khublei means thank you in Khasi.'], nagaland: ['hi', 'English is the official language here.'],
  mizoram: ['hi', 'English is widely spoken; Ka lawm e means thank you in Mizo.'], manipur: ['hi'], 'arunachal pradesh': ['hi', 'Hindi is the common language between tribes.'],
  'andaman and nicobar islands': ['hi'], 'dadra and nagar haveli and daman and diu': ['gu']
};
const COUNTRY = {
  india: 'hi', nepal: 'ne', 'sri lanka': 'si', france: 'fr', belgium: 'fr', monaco: 'fr', spain: 'es', mexico: 'es', argentina: 'es', chile: 'es', peru: 'es', colombia: 'es',
  cuba: 'es', 'costa rica': 'es', italy: 'it', germany: 'de', austria: 'de', switzerland: 'de', portugal: 'pt', brazil: 'pt', japan: 'ja', thailand: 'th',
  indonesia: 'id', malaysia: 'ms', china: 'zh', taiwan: 'zh', 'south korea': 'ko', korea: 'ko', 'united arab emirates': 'ar', 'saudi arabia': 'ar', qatar: 'ar', oman: 'ar',
  egypt: 'ar', jordan: 'ar', morocco: 'ar', bahrain: 'ar', kuwait: 'ar', turkey: 'tr', 'türkiye': 'tr', greece: 'el', cyprus: 'el', vietnam: 'vi', 'viet nam': 'vi'
};
const ENGLISH = ['united kingdom', 'united states', 'australia', 'new zealand', 'ireland', 'canada', 'singapore', 'maldives', 'bhutan', 'south africa', 'philippines', 'malta', 'mauritius'];

// { state, country } as reverse lookup or a place's region writes them.
export function langFor({ state = '', country = '' } = {}) {
  const st = state.toLowerCase().trim(), co = country.toLowerCase().trim();
  if (co === 'india' || (!co && STATE[st])) {
    const [code, note] = STATE[st] || ['hi'];
    return { code, ...L[code], note: note || '', place: state || 'India' };
  }
  if (ENGLISH.includes(co)) return { code: 'en', name: 'English', english: true, place: country, note: co === 'bhutan' ? 'English is widely used; Kuzu zangpo la is hello in Dzongkha.' : co === 'maldives' ? 'English is widely used; Shukuriyaa is thank you in Dhivehi.' : co === 'singapore' ? 'English works everywhere; Malay, Mandarin and Tamil are official too.' : '' };
  const code = COUNTRY[co];
  if (code) return { code, ...L[code], note: co === 'switzerland' ? 'French and Italian are spoken in the west and south.' : co === 'morocco' ? 'French is widely spoken too.' : '', place: country };
  return { code: '', name: '', place: country || state, note: 'No phrase set for this country yet: Google Translate works offline if you download the language.' };
}

// From a region string like "Rajasthan, India" or "Kyoto, Japan".
export function langForRegion(region = '') {
  const parts = String(region).split(',').map(x => x.trim()).filter(Boolean);
  const country = parts.length > 1 ? parts[parts.length - 1] : (COUNTRY[parts[0]?.toLowerCase()] || ENGLISH.includes(parts[0]?.toLowerCase()) ? parts[0] : '');
  const state = parts.length > 1 ? parts[parts.length - 2] : (STATE[parts[0]?.toLowerCase()] ? parts[0] : '');
  return langFor({ state, country: country || (STATE[state.toLowerCase()] ? 'India' : '') });
}

export const hearIt = (lang, text) => `https://translate.google.com/?sl=en&tl=${encodeURIComponent(lang.tl || lang.code)}&text=${encodeURIComponent(text)}&op=translate`;

// The phrases to show, tuned to the traveller's diet.
export function phraseList(lang, diet = 'any') {
  if (!lang?.p) return [];
  const veg = ['vegetarian', 'eggetarian', 'jain', 'vegan'].includes(diet);
  const rows = KEYS.filter(([k]) => lang.p[k] && (k !== 'veg' || veg)).map(([k, en]) => ({ k, en, native: lang.p[k][0], say: lang.p[k][1] }));
  if (diet === 'jain' && lang.p.jain) rows.splice(8, 0, { k: 'jain', en: 'No onion, no garlic', native: lang.p.jain[0], say: lang.p.jain[1] });
  if (diet === 'nonveg' && lang.p.nonveg) rows.splice(8, 0, { k: 'nonveg', en: 'Do you have non-veg?', native: lang.p.nonveg[0], say: lang.p.nonveg[1] });
  return rows;
}

// Emergency numbers we are sure of. Elsewhere: 112 works from most mobile phones; ask your stay.
const SOS = {
  india: [['112', 'All emergencies'], ['108', 'Ambulance (most states)'], ['1363', 'Tourist helpline, 24 hours, many languages']],
  'united arab emirates': [['999', 'Police'], ['998', 'Ambulance']], thailand: [['191', 'Police'], ['1669', 'Ambulance'], ['1155', 'Tourist police']],
  japan: [['110', 'Police'], ['119', 'Fire and ambulance']], 'south korea': [['112', 'Police'], ['119', 'Fire and ambulance'], ['1330', 'Travel helpline']],
  china: [['110', 'Police'], ['120', 'Ambulance']], singapore: [['999', 'Police'], ['995', 'Ambulance and fire']], malaysia: [['999', 'All emergencies']],
  indonesia: [['112', 'All emergencies']], vietnam: [['113', 'Police'], ['115', 'Ambulance']], 'united states': [['911', 'All emergencies']], canada: [['911', 'All emergencies']],
  'united kingdom': [['999', 'All emergencies'], ['112', 'Also works']], australia: [['000', 'All emergencies']], 'new zealand': [['111', 'All emergencies']]
};
const EU = ['france', 'germany', 'italy', 'spain', 'portugal', 'netherlands', 'belgium', 'austria', 'greece', 'ireland', 'switzerland', 'turkey', 'türkiye', 'cyprus', 'croatia', 'czechia', 'poland', 'hungary', 'denmark', 'sweden', 'finland', 'norway'];
export function sosFor(country = 'India') {
  const c = String(country).toLowerCase().trim();
  if (SOS[c]) return SOS[c];
  if (EU.includes(c)) return [['112', 'All emergencies']];
  return [['112', 'Works from most mobile phones; ask your stay for local numbers']];
}
