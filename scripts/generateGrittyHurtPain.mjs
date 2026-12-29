import fs from 'node:fs';
import path from 'node:path';

const VI_TARGET = 10000;
const EN_TARGET = 20000;

const VI_PATH = path.resolve('DIALOGUE/categories/hurt_pain.json');
const EN_PATH = path.resolve('DIALOGUE/categories_en/hurt_pain.json');

const VI_VOICES_M = [
  { voiceId: 'vm_01', personality: 'giang_ho', geminiVoice: 'Fenrir', rate: 1.08, pitchShiftCents: -110 },
  { voiceId: 'vm_04', personality: 'lanh_lung', geminiVoice: 'Charon', rate: 1.04, pitchShiftCents: -145 },
  { voiceId: 'vm_07', personality: 'hung_hang', geminiVoice: 'Fenrir', rate: 1.12, pitchShiftCents: -75 },
  { voiceId: 'vm_11', personality: 'thu_linh', geminiVoice: 'Charon', rate: 1.02, pitchShiftCents: -165 },
  { voiceId: 'vm_16', personality: 'chi_huy', geminiVoice: 'Puck', rate: 1.1, pitchShiftCents: -50 },
];

const VI_VOICES_F = [
  { voiceId: 'vf_02', personality: 'nu_sat_thu', geminiVoice: 'Kore', rate: 1.06, pitchShiftCents: -60 },
  { voiceId: 'vf_08', personality: 'nu_nong_tinh', geminiVoice: 'Kore', rate: 1.11, pitchShiftCents: -30 },
  { voiceId: 'vf_14', personality: 'nu_lanh_lung', geminiVoice: 'Zephyr', rate: 1.02, pitchShiftCents: -85 },
];

// Vietnamese gritty, serious, visceral street/mafia-fight building blocks (zero jokes)
const VI_OPENERS = [
  'Mẹ kiếp,',
  'Chết tiệt,',
  'Khốn thật,',
  'Khốn nạn,',
  'Vãi thật,',
  'Trời đất ơi,',
  'Chết mẹ,',
  'Đau quá,',
  'Đau điếng,',
  'Mẹ nó,',
  'Lạnh cả người,',
  'Không đùa được,',
  'Thật sự chịu rồi,',
  'Cắn răng mà nghe,',
  'Khó thở thật,',
  'Nói thật nhé,',
  'Khoan đã,',
  'Không thể tin nổi,',
  'Ghê thật,',
  'Nặng quá,',
  'Tức thật,',
  'Chết mất,',
  'Khốn kiếp,',
  'Ác thật,',
  'Sợ thật đấy,',
];

const VI_CORES = [
  'lực tay thằng này khủng khiếp thật',
  'nó bóp có một cái mà cổ tay tao đau điếng',
  'tay gì mà khỏe như kìm sắt thế',
  'sức nó kinh thật, dùng hết lực vẫn không đẩy nổi',
  'nó ghì chặt tay tao mà không giằng ra được',
  'vừa rồi nó siết mạnh thêm chút chắc gãy tay thật',
  'không hiểu lực tay đâu ra mà kinh thế',
  'nó mới nắm nhẹ cổ tay thôi mà đau thấu xương rồi',
  'cái lực của nó không giống người thường chút nào',
  'tao chưa từng gặp thằng nào có lực bóp kinh như thế',
  'cú đấm vừa rồi nặng như đá đập thẳng vào ngực',
  'thằng này đánh mạnh thật, không phải kiểu khỏe bình thường',
  'ăn trọn một cú vào hàm mà đầu tao choáng hẳn',
  'cú đó mà trúng thẳng vào sườn chắc gãy xương thật',
  'lực đấm của nó nặng kinh khủng, đỡ cũng bật ngược lại',
  'nó đánh không cần lấy đà nhiều mà vẫn rát đến tận xương',
  'mỗi lần nó vung tay là tao thấy cả lồng ngực rung lên',
  'thằng chó này đánh đau thật, không ngờ nó khỏe tới mức này',
  'vừa rồi mà chậm nửa nhịp chắc tao nằm bẹp luôn rồi',
  'cú va vừa rồi làm cả hai cẳng tay tao tê cứng',
  'xương vai tao nhói lên như sắp trật khớp',
  'cú quật đó ép hết không khí trong phổi tao ra ngoài',
  'tai tao vẫn còn ù đặc sau cú tạt ngang mặt lúc nãy',
  'máu bắt đầu trào ra khóe miệng, vị sắt tanh ngắt',
  'chân tao run lên sau pha đỡ đòn trực diện vừa rồi',
  'đầu gối muốn khuỵu xuống sau cú dẫm nặng như búa tạ',
  'mắt tao mờ đi mất một giây vì cú đánh vào thái dương',
  'bả vai trái giờ gần như mất hết lực nắm vũ khí',
  'lưng đập xuống đất đau đến mức không hít sâu nổi',
  'một pha khóa cổ tay của nó suýt bẻ gãy khớp tao',
  'nó húc vai thôi mà cả người tao văng bật ra sau',
  'đấm trả vào ngực nó mà tay tao đau ngược lại như đấm vào tường',
  'nhìn thân hình vậy thôi chứ lực phát ra thực sự quá đáng sợ',
  'sức nặng trên từng cú ra đòn khiến xương cốt tao rạn ra',
  'nó lao vào áp sát nhanh đến mức không kịp dựng tay che',
  'pha tống thẳng vào bụng làm ruột gan tao quặn lại từng cơn',
  'cổ tay phải giờ đỏ bầm và run bần bật không giữ chặt được nữa',
  'bàn tay nó siết lấy cổ áo khiến tao ngạt thở ngay lập tức',
  'nó đánh lạnh lùng mà cú nào cú nấy như muốn lấy mạng',
  'một cú gạt tay thôi cũng đủ làm lệch cả thế đứng của tao',
  'mũi tao đau buốt, hơi thở nóng rát và nặng nhọc hẳn đi',
  'mồ hôi lạnh chảy dọc sống lưng vì sức ép nó tạo ra',
  'nó không hề khoe khoang, chỉ ra đòn gọn và cực kỳ nặng',
  'cú chỏ ngang vừa rồi khiến hàm dưới tao tê rần mất cảm giác',
  'mỗi lần chạm đòn là chấn động chạy thẳng lên tận khớp vai',
];

const VI_CLOSERS = [
  'tao đỡ mà tay muốn gãy đến nơi rồi.',
  'cả cánh tay giờ vẫn còn tê rần.',
  'nói thật là tao bắt đầu thấy lạnh gáy rồi đấy.',
  'chậm thêm chút nữa chắc tao không đứng dậy nổi.',
  'tao biết nó mạnh nhưng không ngờ lại tới mức này.',
  'xương cốt trong người giờ nhức buốt hết cả lên.',
  'đỡ cũng đau mà không đỡ còn thảm hơn.',
  'mỗi hơi thở bây giờ đều kéo theo cơn đau ở sườn.',
  'tao phải cắn chặt răng mới không khuỵu xuống.',
  'lực như thế này đúng là quá sức chịu đựng.',
  'đừng ai xem thường thằng này nữa.',
  'tao còn chẳng kịp nhìn rõ hướng đòn tiếp theo.',
  'trúng thêm một cú như thế nữa là gục thật.',
  'nó vẫn chưa dùng hết sức đâu, tao cảm nhận rõ luôn.',
  'giờ chỉ còn gắng gồng trụ vững từng giây thôi.',
  'cái đau này không đùa được một chút nào.',
  'thật sự không thể tin nổi có người khỏe đến vậy.',
  'nắm chặt lại mà các ngón tay vẫn cứ run lên.',
  'nó đánh kiểu này thì không có chỗ cho sai lầm.',
  'máu nóng dồn lên mặt nhưng đầu phải giữ tỉnh táo.',
  'một bước hụt thôi là nằm lại tại đây ngay.',
  'không có thời gian than vãn, phải giữ khoảng cách ngay.',
  'tao thấy rõ chênh lệch lực đánh qua từng pha chạm tay.',
  'bản năng cứ gào lên bảo tao phải lùi lại gấp.',
  'thế trận này nặng nề hơn tao nghĩ rất nhiều.',
  'chưa bao giờ tao thấy mình yếu thế đến mức này.',
  'đứng thẳng được lúc này đã là cố hết sức rồi.',
  'hơi thở đứt quãng mà nó vẫn ép sát không buông.',
  'nó ra tay dứt khoát tới mức không cho tao cơ hội thở.',
  'thằng này nguy hiểm hơn cả lời đồn bên ngoài.',
  'tay tao nóng ran nhưng bên trong khớp thì buốt giá.',
  'đau thấu tận óc nhưng mắt không dám rời khỏi nó.',
  'mất thêm nhịp nữa là nó khóa chặt cổ tao ngay.',
  'đây không còn là đánh thử nữa, nó đang đánh chết thật.',
  'phải siết chặt răng lại, chưa được phép ngã xuống.',
];

// English gritty, serious, visceral adult mafia/street-fight building blocks (zero jokes)
const EN_OPENERS = [
  'Damn,',
  'Hell,',
  'Shit,',
  'Goddamn,',
  'Jesus,',
  'Damn it,',
  'What the hell,',
  'No joke,',
  'Listen,',
  'I swear,',
  'Back off,',
  'For real,',
  'Hell no,',
  'My god,',
  'Screw this,',
  'Unbelievable,',
  'Damn right it hurts,',
  'Hold on,',
  'Bloody hell,',
  'Not good,',
  'Seriously,',
  'That hurts like hell,',
  'No way,',
  'Brace yourself,',
  'Stay sharp,',
  'Cold sweat,',
  'Damn bastard,',
  'Hard hit,',
  'Too heavy,',
  'Wait a second,',
];

const EN_CORES = [
  'the grip strength on this guy is insane',
  'he grabbed my wrist once and it felt like crushing iron',
  'what kind of hand strength is that, I cannot pull free',
  'I shoved with everything I had and he barely moved',
  'he clamped down on my arm and I felt totally helpless',
  'if he squeezed one second harder my wrist would snap',
  'where the hell does that raw grip power come from',
  'even a light hold from him hurts straight through the bone',
  'that strength is not normal, I can feel it right away',
  'I have never faced anyone with grip power like this',
  'that punch landed like solid concrete across my guard',
  'this bastard hits way too hard to be just strong',
  'one shot clipped my jaw and my whole head is spinning',
  'if that landed clean on my ribs something would break',
  'his punches are brutal, blocking still sent me flying back',
  'he threw that with barely a windup and it shook my bones',
  'every time he swings my entire chest vibrates on impact',
  'I did not think anyone could hit with that much dead weight',
  'half a second slower and that blow would have dropped me flat',
  'blocking that straight shot left both forearms completely numb',
  'my left shoulder popped hard enough to almost dislocate',
  'that body slam knocked every ounce of air out of my lungs',
  'my ears are still ringing from that glancing hook',
  'I taste iron in my mouth, my lip is definitely split',
  'my legs shook right after absorbing that frontal impact',
  'my knees nearly buckled under the weight of that downward strike',
  'my vision went dark for a beat from that temple shot',
  'my weapon arm is barely gripping tight enough right now',
  'hitting the ground knocked the breath right out of my chest',
  'that wrist lock came inches from snapping the joint clean',
  'a simple shoulder check from him launched me off my feet',
  'punching his chest hurt my own knuckles like hitting stone',
  'for someone that build the output power is terrifying',
  'every clash sends a violent jolt straight up into my collarbone',
  'he closed the gap before I could even lift my guard',
  'that gut shot doubled me over and made my stomach lock up',
  'my right wrist is bruised dark and shaking hard',
  'he got one hand on my collar and choked off my breathing',
  'there is zero hesitation, every swing is thrown to finish',
  'one swat from his forearm ruined my entire stance',
  'my nose is burning and every breath feels sharp and heavy',
  'cold sweat is running down my back from the pressure alone',
  'he does not talk big, he just strikes clean and lethal',
  'that short elbow left my entire lower jaw numb',
  'my palms went raw just trying to redirect that blow',
  'taking his rush head-on rattled my teeth through the guard',
  'his follow-through hits harder than most people swing all out',
  'my ribs ache every time I pull air back in',
  'he pinned my shoulder and shut down all my leverage instantly',
  'one low kick made my whole calf lock up in pain',
];

const EN_CLOSERS = [
  'blocking it felt like my arm was about to snap.',
  'both arms are still humming numb from the shock.',
  'honestly my nerves are ice cold right now.',
  'one step slower and I would be out cold on the floor.',
  'I knew he was strong but not on this level.',
  'every bone in my upper body is throbbing hard.',
  'guarding hurts bad and taking it clean is worse.',
  'every single breath cuts straight through my ribs.',
  'I had to bite down hard just to stay standing.',
  'nobody should shrug off that kind of raw force.',
  'do not underestimate this man for one second.',
  'I barely even saw the angle on his next strike.',
  'one more clean hit like that and I am finished.',
  'he is not even going full power yet, I can tell.',
  'all I can do right now is grit my teeth and hold.',
  'there is nothing funny about pain this sharp.',
  'I still cannot believe a human hits that hard.',
  'my fingers keep shaking when I tighten my grip.',
  'fighting him leaves zero room for a single mistake.',
  'my head is hot with blood but I have to stay sharp.',
  'one missed step and I am going down permanently.',
  'no time to complain, I need distance right now.',
  'you feel the gap in power on every single block.',
  'every instinct is screaming at me to step back.',
  'this fight is way uglier than I signed up for.',
  'I have never felt this outmatched up close.',
  'just keeping my feet steady takes everything I have.',
  'my chest is heaving and he still will not let up.',
  'he presses forward so fast I cannot catch a breath.',
  'this guy is far more dangerous than the rumors said.',
  'my hands are burning while the joints feel dead cold.',
  'my skull is pounding but I cannot take my eyes off him.',
  'lose one more beat and he locks my throat clean.',
  'this is not a spar, he is trying to break me.',
  'clench your jaw and refuse to hit the dirt.',
  'that weight behind his shoulders is pure brutality.',
  'my balance almost shattered on contact alone.',
  'keep moving because standing still means getting crushed.',
  'my forearm is already bruising under the guard.',
  'if he gets another hold like that it is over.',
];

function generateSet(targetCount, existingSet, lang, openers, cores, closers) {
  const results = [];
  const used = new Set(existingSet);

  // Use a deterministic coprime stride over (opener, core, closer) space for even variety & instant zero-dup generation
  const oLen = openers.length;
  const cLen = cores.length;
  const eLen = closers.length;
  const totalSpace = oLen * cLen * eLen;
  if (totalSpace < targetCount) {
    throw new Error(`Not enough combinations for ${lang}: ${totalSpace} < ${targetCount}`);
  }

  let idx = 0;
  const stride = lang === 'vi' ? 7919 : 15485863;
  while (results.length < targetCount && idx < totalSpace * 2) {
    const pos = (idx * stride) % totalSpace;
    idx++;
    const o = pos % oLen;
    const c = Math.floor(pos / oLen) % cLen;
    const e = Math.floor(pos / (oLen * cLen)) % eLen;
    const text = `${openers[o]} ${cores[c]} — ${closers[e]}`;
    const norm = text.toLowerCase();
    if (used.has(norm)) continue;
    used.add(norm);

    const isFemale = results.length % 4 === 3;
    const voicePool = lang === 'vi' ? (isFemale ? VI_VOICES_F : VI_VOICES_M) : [];
    const vp = voicePool.length > 0 ? voicePool[results.length % voicePool.length] : null;
    const idNum = String(results.length + 1).padStart(5, '0');
    const isLowHp = results.length % 3 === 0;
    const emotions = ['pain', 'rage', 'panic', 'anger', 'defiant'];
    const emotion = emotions[results.length % emotions.length];

    results.push({
      id: lang === 'vi' ? `DLG_GRITTY_VI_${idNum}` : `DLG_GRITTY_EN_${idNum}`,
      text,
      language: lang,
      voiceId: vp ? vp.voiceId : isFemale ? 'vf_02' : 'vm_01',
      gender: isFemale ? 'female' : 'male',
      personality: vp ? vp.personality : isFemale ? 'nu_sat_thu' : 'giang_ho',
      triggerEvent: isLowHp ? 'PLAYER_LOW_HEALTH' : 'PLAYER_GET_HIT',
      category: 'hurt_pain',
      emotion,
      profanityLevel: 2,
      urgency: isLowHp ? 5 : 4,
      priority: 5,
      cooldownSec: 1.8,
      subtitle: text,
      audioAsset: {
        provider: 'auto',
        voiceVi: isFemale ? 'vi-VN-HoaiMyNeural' : 'vi-VN-NamMinhNeural',
        voiceEn: isFemale ? 'en-US-AriaNeural' : 'en-US-GuyNeural',
        geminiVoice: vp ? vp.geminiVoice : isFemale ? 'Kore' : 'Fenrir',
        rate: vp ? vp.rate : 1.08,
        pitchShiftCents: vp ? vp.pitchShiftCents : -90,
      },
      contextTags:
        lang === 'vi'
          ? ['hurt', 'damage', 'reaction', 'gritty_real', 'mafia_serious']
          : ['hurt', 'damage', 'reaction', 'gritty_real', 'mafia_serious', 'english'],
      variationGroup: lang === 'vi' ? 'hurt_pain_gritty_real_vi' : 'hurt_pain_gritty_real_en',
    });
  }

  return results;
}

function updateFile(filePath, prefix, targetCount, lang, openers, cores, closers) {
  const existing = JSON.parse(fs.readFileSync(filePath, 'utf8')).filter(
    (item) => !String(item.id || '').startsWith(prefix),
  );
  const existingNorms = new Set(existing.map((x) => String(x.text || '').trim().toLowerCase()));
  const additions = generateSet(targetCount, existingNorms, lang, openers, cores, closers);
  const combined = [...existing, ...additions];
  fs.writeFileSync(filePath, JSON.stringify(combined));
  const checkUnique = new Set(additions.map((x) => x.text.toLowerCase())).size;
  console.log(
    `${path.basename(path.dirname(filePath))}/${path.basename(filePath)}: base=${existing.length} + added=${additions.length} (unique=${checkUnique}) => total=${combined.length}`,
  );
}

updateFile(VI_PATH, 'DLG_GRITTY_VI_', VI_TARGET, 'vi', VI_OPENERS, VI_CORES, VI_CLOSERS);
updateFile(EN_PATH, 'DLG_GRITTY_EN_', EN_TARGET, 'en', EN_OPENERS, EN_CORES, EN_CLOSERS);
