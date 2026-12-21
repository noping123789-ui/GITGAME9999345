import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'DIALOGUE');
const CAT_DIR = path.join(OUT_DIR, 'categories');

fs.mkdirSync(CAT_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// 1. 50 DISTINCT MATURE STREAMER / CASTER VOICE PROFILES (28 Male + 22 Female)
// ---------------------------------------------------------------------------
const VOICE_PROFILES = [
  // MALE (28)
  { voiceId: 'vm_01', gender: 'male', name: 'Hải Năng Lượng', personalityGroup: 'nang_luong', labelVi: 'Streamer giàu năng lượng, gần gũi khán giả', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Puck', pitchShiftCents: 120, rate: 1.14, formantLowDb: -0.8, formantPresenceDb: 3.2, emotionBias: 'excited', profanityAffinity: 0.25, signatureSlang: 'nói thật với anh em, quá gắt', laughStyle: 'cười sảng khoái tự nhiên', screamStyle: 'hô hào phấn khích kiểu livestream', hurtStyle: 'giật mình kêu trời', victoryStyle: 'cháy hết mình cùng người xem' },
  { voiceId: 'vm_02', gender: 'male', name: 'Long Nhiệt Huyết', personalityGroup: 'nhiet_huyet', labelVi: 'Bình luận viên nhiệt huyết, thẳng thắn', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Fenrir', pitchShiftCents: -110, rate: 1.06, formantLowDb: 3.5, formantPresenceDb: 2.2, emotionBias: 'anger', profanityAffinity: 0.3, signatureSlang: 'thề luôn, cực căng', laughStyle: 'cười trầm hào sảng', screamStyle: 'bùng nổ dứt khoát', hurtStyle: 'bực bội thật sự', victoryStyle: 'khí thế lan tỏa cả phòng chat' },
  { voiceId: 'vm_03', gender: 'male', name: 'Khoa Cà Khịa Duyên', personalityGroup: 'ca_khia', labelVi: 'Cà khịa duyên dáng, hay tương tác kênh chat', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Puck', pitchShiftCents: 80, rate: 1.12, formantLowDb: 0.2, formantPresenceDb: 3.4, emotionBias: 'sarcastic', profanityAffinity: 0.2, signatureSlang: 'anh em thấy sao chứ', laughStyle: 'cười hóm hỉnh', screamStyle: 'trầm trồ pha trò', hurtStyle: 'cười trừ bất lực', victoryStyle: 'trêu nhẹ nhưng sâu cay' },
  { voiceId: 'vm_04', gender: 'male', name: 'Bình Hài Hước', personalityGroup: 'hai_huoc', labelVi: 'Hài hước tự nhiên, kể chuyện cuốn hút', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Puck', pitchShiftCents: 55, rate: 1.1, formantLowDb: 0.9, formantPresenceDb: 2.8, emotionBias: 'teasing', profanityAffinity: 0.15, signatureSlang: 'thú thật anh em ạ', laughStyle: 'cười vui vẻ kéo dài', screamStyle: 'bất ngờ dí dỏm', hurtStyle: 'than nhẹ cho vui', victoryStyle: 'quẩy cùng người xem' },
  { voiceId: 'vm_05', gender: 'male', name: 'Sơn Trầm Tĩnh', personalityGroup: 'lanh_lung', labelVi: 'Phân tích điềm tĩnh, giọng trầm cuốn', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Charon', pitchShiftCents: -195, rate: 0.96, formantLowDb: 3.2, formantPresenceDb: 1.4, emotionBias: 'confident', profanityAffinity: 0.1, signatureSlang: 'để ý nhịp này nhé', laughStyle: 'cười nhẹ tự tin', screamStyle: 'nhấn giọng sắc bén', hurtStyle: 'bình tĩnh nhận xét', victoryStyle: 'gật gù mãn nguyện' },
  { voiceId: 'vm_06', gender: 'male', name: 'Hùng Máu Lửa', personalityGroup: 'mau_lua', labelVi: 'Bình luận cháy máy, đẩy cảm xúc cao trào', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Fenrir', pitchShiftCents: -220, rate: 1.04, formantLowDb: 4.5, formantPresenceDb: 2.6, emotionBias: 'rage', profanityAffinity: 0.35, signatureSlang: 'không thể tin nổi', laughStyle: 'cười lớn sảng khoái', screamStyle: 'bùng nổ cao trào', hurtStyle: 'hít sâu gầm nhẹ', victoryStyle: 'vỡ òa cảm xúc' },
  { voiceId: 'vm_07', gender: 'male', name: 'Đức Tự Tin', personalityGroup: 'tu_tin', labelVi: 'Game thủ kỳ cựu, đọc tình huống nhanh', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Puck', pitchShiftCents: 35, rate: 1.11, formantLowDb: 0.6, formantPresenceDb: 3.2, emotionBias: 'confident', profanityAffinity: 0.2, signatureSlang: 'tôi đã bảo rồi mà', laughStyle: 'cười đắc ý', screamStyle: 'hô vang đúng dự đoán', hurtStyle: 'thừa nhận đối thủ hay', victoryStyle: 'giao lưu tự hào với fan' },
  { voiceId: 'vm_08', gender: 'male', name: 'Tuấn Thẳng Tính', personalityGroup: 'thang_tinh', labelVi: 'Nói chuyện đời thường, cực thật lòng', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Fenrir', pitchShiftCents: 15, rate: 1.08, formantLowDb: 1.6, formantPresenceDb: 3.0, emotionBias: 'defiant', profanityAffinity: 0.3, signatureSlang: 'hỏi thật anh em', laughStyle: 'cười khảng khái', screamStyle: 'gắt nhẹ đúng chỗ', hurtStyle: 'tiếc hùi hụi', victoryStyle: 'đập bàn khoái chí' },
  { voiceId: 'vm_09', gender: 'male', name: 'Tùng Kịch Tính', personalityGroup: 'kich_tinh', labelVi: 'Dễ thót tim, phản ứng siêu chân thật', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Puck', pitchShiftCents: 170, rate: 1.19, formantLowDb: -1.4, formantPresenceDb: 3.6, emotionBias: 'panic', profanityAffinity: 0.25, signatureSlang: 'đứng tim thật sự', laughStyle: 'cười thở phào', screamStyle: 'giật mình cao giọng', hurtStyle: 'hốt hoảng chân thật', victoryStyle: 'mừng đến run giọng' },
  { voiceId: 'vm_10', gender: 'male', name: 'Vũ Điện Ảnh', personalityGroup: 'dien_anh', labelVi: 'Giọng trầm điện ảnh, kể trận như phim', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Charon', pitchShiftCents: -270, rate: 0.9, formantLowDb: 5.2, formantPresenceDb: 1.8, emotionBias: 'hatred', profanityAffinity: 0.15, signatureSlang: 'khung cảnh quá đỉnh', laughStyle: 'cười trầm bí ẩn', screamStyle: 'nhấn mạnh uy lực', hurtStyle: 'thở dài kịch tính', victoryStyle: 'kết màn như phim chiếu rạp' },
  { voiceId: 'vm_11', gender: 'male', name: 'Minh Nhanh Nhẹn', personalityGroup: 'nhanh_nhen', labelVi: 'Bắt khoảnh khắc nhạy bén, nhịp nhanh', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Puck', pitchShiftCents: 95, rate: 1.16, formantLowDb: -0.3, formantPresenceDb: 3.4, emotionBias: 'excited', profanityAffinity: 0.2, signatureSlang: 'chớp mắt là xong', laughStyle: 'cười tinh quái', screamStyle: 'bắt nét tức thì', hurtStyle: 'tiếc pha lỡ nhịp', victoryStyle: 'tổng kết nhanh gọn' },
  { voiceId: 'vm_12', gender: 'male', name: 'Nam Đồng Hành', personalityGroup: 'dong_hanh', labelVi: 'Anh em chí cốt, luôn cổ vũ đội hình', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Puck', pitchShiftCents: 65, rate: 1.09, formantLowDb: 0.8, formantPresenceDb: 2.9, emotionBias: 'teasing', profanityAffinity: 0.18, signatureSlang: 'phối hợp đẹp đấy', laughStyle: 'cười thân thiện', screamStyle: 'gọi nhau ăn ý', hurtStyle: 'động viên nhau ngay', victoryStyle: 'cảm ơn cả đội' },
  { voiceId: 'vm_13', gender: 'male', name: 'Đại Lão Làng', personalityGroup: 'day_dan', labelVi: 'BLV kỳ cựu, kinh nghiệm dày dạn', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Charon', pitchShiftCents: -155, rate: 0.99, formantLowDb: 3.6, formantPresenceDb: 2.0, emotionBias: 'confident', profanityAffinity: 0.12, signatureSlang: 'đúng sách giáo khoa', laughStyle: 'cười hào sảng', screamStyle: 'hô vang quyết định', hurtStyle: 'đánh giá khách quan', victoryStyle: 'tôn vinh màn trình diễn' },
  { voiceId: 'vm_14', gender: 'male', name: 'Khôi Bốc Lửa', personalityGroup: 'hung_hang', labelVi: 'Máu chiến hết nấc, thích pha all-in', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Fenrir', pitchShiftCents: -75, rate: 1.14, formantLowDb: 3.2, formantPresenceDb: 3.0, emotionBias: 'rage', profanityAffinity: 0.35, signatureSlang: 'tất tay pha này', laughStyle: 'cười đầy phấn khích', screamStyle: 'gào đầy cảm xúc', hurtStyle: 'càng thua càng hăng', victoryStyle: 'khuấy động cả kênh' },
  { voiceId: 'vm_15', gender: 'male', name: 'Phong Ngắn Gọn', personalityGroup: 'it_noi_chat', labelVi: 'Ít nói nhưng câu nào chất câu đó', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Charon', pitchShiftCents: -180, rate: 0.95, formantLowDb: 2.8, formantPresenceDb: 2.3, emotionBias: 'anger', profanityAffinity: 0.2, signatureSlang: 'gọn gàng, quá chất', laughStyle: 'cười nhẹ đúng lúc', screamStyle: 'một câu chốt hạ', hurtStyle: 'thở nhẹ rồi bỏ qua', victoryStyle: 'một lời kết đắt giá' },
  { voiceId: 'vm_16', gender: 'male', name: 'Cường Thực Chiến', personalityGroup: 'nhiet_huyet', labelVi: 'Game thủ thực chiến, chia sẻ mẹo hay', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Fenrir', pitchShiftCents: -40, rate: 1.07, formantLowDb: 2.0, formantPresenceDb: 2.8, emotionBias: 'defiant', profanityAffinity: 0.22, signatureSlang: 'kinh nghiệm xương máu', laughStyle: 'cười ấm áp', screamStyle: 'nhấn điểm mấu chốt', hurtStyle: 'rút kinh nghiệm ngay', victoryStyle: 'chia vui với khán giả' },
  { voiceId: 'vm_17', gender: 'male', name: 'Hoàng Cao Trào', personalityGroup: 'mau_lua', labelVi: 'Chuyên đẩy nhịp ở những pha combat lớn', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Fenrir', pitchShiftCents: -135, rate: 1.1, formantLowDb: 4.0, formantPresenceDb: 2.7, emotionBias: 'excited', profanityAffinity: 0.25, signatureSlang: 'nổi da gà luôn', laughStyle: 'cười vang rền', screamStyle: 'đẩy tốc độ cực nhanh', hurtStyle: 'suýt xoa tiếc nuối', victoryStyle: 'ăn mừng cuồng nhiệt' },
  { voiceId: 'vm_18', gender: 'male', name: 'Kiên Tỉnh Táo', personalityGroup: 'ca_khia', labelVi: 'Nhận xét tỉnh bơ nhưng cực buồn cười', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Charon', pitchShiftCents: -55, rate: 1.01, formantLowDb: 1.2, formantPresenceDb: 2.1, emotionBias: 'sarcastic', profanityAffinity: 0.15, signatureSlang: 'khó đỡ thật sự', laughStyle: 'cười tỉnh rụi', screamStyle: 'giọng bất ngờ hài hước', hurtStyle: 'nói thật không né', victoryStyle: 'khen đúng mực, dí dỏm' },
  { voiceId: 'vm_19', gender: 'male', name: 'Thắng Phóng Khoáng', personalityGroup: 'hai_huoc', labelVi: 'Ông anh thân thiện, chuyện trò tự nhiên', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Puck', pitchShiftCents: -25, rate: 1.07, formantLowDb: 1.9, formantPresenceDb: 2.5, emotionBias: 'celebration', profanityAffinity: 0.18, signatureSlang: 'quá đã luôn anh em', laughStyle: 'cười rộn rã', screamStyle: 'reo vui hào sảng', hurtStyle: 'lạc quan pha trò', victoryStyle: 'hẹn anh em trận kế' },
  { voiceId: 'vm_20', gender: 'male', name: 'Lâm Săn Pha Đẹp', personalityGroup: 'nang_luong', labelVi: 'Mê pha highlight, tốc độ bình luận cao', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Puck', pitchShiftCents: 110, rate: 1.15, formantLowDb: -0.6, formantPresenceDb: 3.4, emotionBias: 'excited', profanityAffinity: 0.2, signatureSlang: 'cắt highlight ngay', laughStyle: 'cười phấn khích', screamStyle: 'gọi tên pha xử lý', hurtStyle: 'tiếc pha lỡ mất clip', victoryStyle: 'khoe trọn khoảnh khắc' },
  { voiceId: 'vm_21', gender: 'male', name: 'Tài Chuyên Boss', personalityGroup: 'nhanh_nhen', labelVi: 'Đọc bài Boss cực chuẩn, nhắc né chiêu', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Fenrir', pitchShiftCents: 15, rate: 1.11, formantLowDb: 1.5, formantPresenceDb: 3.1, emotionBias: 'defiant', profanityAffinity: 0.2, signatureSlang: 'canh đúng nhịp này', laughStyle: 'cười khoái chí', screamStyle: 'cảnh báo kịp giây', hurtStyle: 'rút bài học rõ ràng', victoryStyle: 'hạ Boss đầy thuyết phục' },
  { voiceId: 'vm_22', gender: 'male', name: 'Dũng Bộc Trực', personalityGroup: 'day_dan', labelVi: 'Giọng dày ấm, tôn trọng đối thủ', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Fenrir', pitchShiftCents: -165, rate: 1.03, formantLowDb: 4.2, formantPresenceDb: 2.2, emotionBias: 'anger', profanityAffinity: 0.18, signatureSlang: 'đánh sòng phẳng mới đã', laughStyle: 'cười vang chân thành', screamStyle: 'gầm đầy uy lực', hurtStyle: 'tâm phục khẩu phục', victoryStyle: 'công nhận cả hai bên' },
  { voiceId: 'vm_23', gender: 'male', name: 'Bảo Song Ngữ', personalityGroup: 'tu_tin', labelVi: 'Caster song ngữ VI/EN hiện đại', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Puck', pitchShiftCents: 50, rate: 1.13, formantLowDb: 0.3, formantPresenceDb: 3.3, emotionBias: 'confident', profanityAffinity: 0.18, signatureSlang: 'clean play, real talk', laughStyle: 'cười hiện đại', screamStyle: 'bùng nổ chuẩn esports', hurtStyle: 'nhận lỗi vui vẻ', victoryStyle: 'outro gọn gàng chuyên nghiệp' },
  { voiceId: 'vm_24', gender: 'male', name: 'Việt Nhịp Gắt', personalityGroup: 'mau_lua', labelVi: 'Không bao giờ ngồi yên khi combat nổ', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Fenrir', pitchShiftCents: -85, rate: 1.15, formantLowDb: 3.2, formantPresenceDb: 3.5, emotionBias: 'rage', profanityAffinity: 0.3, signatureSlang: 'cháy thật sự rồi', laughStyle: 'cười giòn tan', screamStyle: 'tốc độ dồn dập', hurtStyle: 'bực nhưng vẫn cuốn', victoryStyle: 'hét phấn khích cực đã' },
  { voiceId: 'vm_25', gender: 'male', name: 'Huy Tám Chuyện', personalityGroup: 'dong_hanh', labelVi: 'Tương tác bình luận liên tục với khán giả', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Puck', pitchShiftCents: 130, rate: 1.14, formantLowDb: -0.6, formantPresenceDb: 3.2, emotionBias: 'teasing', profanityAffinity: 0.15, signatureSlang: 'anh em comment đi', laughStyle: 'cười vui tai', screamStyle: 'gọi kênh chat sôi nổi', hurtStyle: 'than nhẹ cho đồng cảm', victoryStyle: 'đọc bình luận ăn mừng' },
  { voiceId: 'vm_26', gender: 'male', name: 'Trọng Sử Thi', personalityGroup: 'dien_anh', labelVi: 'Kể trận như thiên sử thi hoành tráng', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Charon', pitchShiftCents: -250, rate: 0.92, formantLowDb: 4.8, formantPresenceDb: 2.3, emotionBias: 'hatred', profanityAffinity: 0.12, signatureSlang: 'khoảnh khắc để đời', laughStyle: 'cười trầm ấm', screamStyle: 'hào sảng rung chuyển', hurtStyle: 'trầm lắng sâu sắc', victoryStyle: 'khép lại đầy dư âm' },
  { voiceId: 'vm_27', gender: 'male', name: 'Quân Khó Tính', personalityGroup: 'thang_tinh', labelVi: 'Phê bình chiến thuật sắc sảo, thẳng thắn', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Charon', pitchShiftCents: -15, rate: 1.08, formantLowDb: 1.4, formantPresenceDb: 3.0, emotionBias: 'anger', profanityAffinity: 0.25, signatureSlang: 'pha đó hơi vội đấy', laughStyle: 'cười nửa miệng', screamStyle: 'nhấn mạnh lỗi chí mạng', hurtStyle: 'thở dài tiếc cho đội', victoryStyle: 'khen thật lòng khi xứng đáng' },
  { voiceId: 'vm_28', gender: 'male', name: 'Titan Đế Vương (Boss)', personalityGroup: 'dien_anh', labelVi: 'Boss nam trầm uy quyền, chấn động', baseVoiceVi: 'vi-VN-NamMinhNeural', baseVoiceEn: 'en-US-GuyNeural', geminiVoice: 'Charon', pitchShiftCents: -400, rate: 0.84, formantLowDb: 7.0, formantPresenceDb: 2.0, emotionBias: 'rage', profanityAffinity: 0.15, signatureSlang: 'thử bước lên đây', laughStyle: 'gầm trầm vang dội', screamStyle: 'rống địa chấn', hurtStyle: 'gầm đầy uy nghi', victoryStyle: 'tuyên bố áp đảo' },

  // FEMALE (22)
  { voiceId: 'vf_01', gender: 'female', name: 'Linh Cá Tính', personalityGroup: 'nu_ca_tinh', labelVi: 'Nữ streamer thẳng tính, nói chuyện cực cuốn', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Kore', pitchShiftCents: -70, rate: 1.08, formantLowDb: 2.0, formantPresenceDb: 3.2, emotionBias: 'anger', profanityAffinity: 0.25, signatureSlang: 'nói thật nhé mọi người', laughStyle: 'cười sắc sảo tự nhiên', screamStyle: 'bật giọng máu lửa', hurtStyle: 'tiếc ra mặt', victoryStyle: 'chia vui rạng rỡ' },
  { voiceId: 'vf_02', gender: 'female', name: 'Vy Năng Động', personalityGroup: 'nu_nang_dong', labelVi: 'Nữ streamer hoạt ngôn, tương tác liên tục', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Zephyr', pitchShiftCents: 150, rate: 1.18, formantLowDb: -1.1, formantPresenceDb: 3.6, emotionBias: 'excited', profanityAffinity: 0.2, signatureSlang: 'mọi người nhìn kìa', laughStyle: 'cười giòn tan vui vẻ', screamStyle: 'hào hứng cực độ', hurtStyle: 'tròn mắt bất ngờ', victoryStyle: 'ăn mừng náo nhiệt' },
  { voiceId: 'vf_03', gender: 'female', name: 'Mai Tinh Nghịch', personalityGroup: 'nu_tinh_nghich', labelVi: 'Duyên dáng, hay tung hứng cùng kênh chat', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Zephyr', pitchShiftCents: 115, rate: 1.13, formantLowDb: -0.4, formantPresenceDb: 3.1, emotionBias: 'teasing', profanityAffinity: 0.12, signatureSlang: 'hụt mất rồi nha', laughStyle: 'cười khúc khích duyên', screamStyle: 'reo vui tự nhiên', hurtStyle: 'cười trừ đáng yêu', victoryStyle: 'nháy mắt chọc nhẹ' },
  { voiceId: 'vf_04', gender: 'female', name: 'Trang Sắc Sảo', personalityGroup: 'nu_ca_khia', labelVi: 'Châm chọc thông minh, bình luận tinh tế', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Kore', pitchShiftCents: 30, rate: 1.11, formantLowDb: 0.2, formantPresenceDb: 3.6, emotionBias: 'sarcastic', profanityAffinity: 0.2, signatureSlang: 'cũng thú vị đấy chứ', laughStyle: 'cười mỉm hóm hỉnh', screamStyle: 'chốt câu quá chuẩn', hurtStyle: 'nhận xét thẳng thắn', victoryStyle: 'khen khéo mà vui' },
  { voiceId: 'vf_05', gender: 'female', name: 'Hà Bùng Nổ', personalityGroup: 'nu_bung_no', labelVi: 'Giọng cao trào cực đã ở pha lật kèo', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Kore', pitchShiftCents: 15, rate: 1.14, formantLowDb: 1.3, formantPresenceDb: 3.5, emotionBias: 'rage', profanityAffinity: 0.28, signatureSlang: 'quá điên rồ rồi', laughStyle: 'cười sảng khoái', screamStyle: 'bật năng lượng đỉnh nóc', hurtStyle: 'nín thở theo dõi', victoryStyle: 'hét mừng trọn cảm xúc' },
  { voiceId: 'vf_06', gender: 'female', name: 'Băng Điềm Tĩnh', personalityGroup: 'nu_lanh_lung', labelVi: 'Phân tích nhẹ nhàng, giọng mát tai', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Kore', pitchShiftCents: -115, rate: 0.96, formantLowDb: 1.6, formantPresenceDb: 1.9, emotionBias: 'confident', profanityAffinity: 0.08, signatureSlang: 'rất gọn gàng', laughStyle: 'cười nhẹ tinh tế', screamStyle: 'nhấn đúng khoảnh khắc', hurtStyle: 'giữ bình tĩnh tốt', victoryStyle: 'kết luận thuyết phục' },
  { voiceId: 'vf_07', gender: 'female', name: 'Ngọc Tự Tin', personalityGroup: 'nu_tu_tin', labelVi: 'Nữ BLV bản lĩnh, làm chủ sân khấu', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Kore', pitchShiftCents: -25, rate: 1.06, formantLowDb: 1.2, formantPresenceDb: 2.9, emotionBias: 'confident', profanityAffinity: 0.15, signatureSlang: 'hoàn toàn xứng đáng', laughStyle: 'cười tự tin ấm áp', screamStyle: 'hô vang khí thế', hurtStyle: 'lạc quan phân tích', victoryStyle: 'rạng rỡ kết màn' },
  { voiceId: 'vf_08', gender: 'female', name: 'Thư Hài Hước', personalityGroup: 'nu_hai_huoc', labelVi: 'Kể chuyện duyên, luôn tạo tiếng cười', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Zephyr', pitchShiftCents: 85, rate: 1.12, formantLowDb: 0.4, formantPresenceDb: 3.0, emotionBias: 'teasing', profanityAffinity: 0.15, signatureSlang: 'xem mà bật cười', laughStyle: 'cười sảng khoái không ngừng', screamStyle: 'phản ứng siêu vui', hurtStyle: 'tự trêu mình cho vui', victoryStyle: 'kết trận đầy năng lượng' },
  { voiceId: 'vf_09', gender: 'female', name: 'Yến Quyết Đoán', personalityGroup: 'nu_thang_tinh', labelVi: 'Thích kèo solo sòng phẳng, nói là làm', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Kore', pitchShiftCents: -45, rate: 1.1, formantLowDb: 1.8, formantPresenceDb: 3.3, emotionBias: 'defiant', profanityAffinity: 0.25, signatureSlang: 'vào việc luôn', laughStyle: 'cười đầy bản lĩnh', screamStyle: 'kêu gọi tổng tấn công', hurtStyle: 'quyết không nản', victoryStyle: 'khẳng định đẳng cấp' },
  { voiceId: 'vf_10', gender: 'female', name: 'Nữ Hoàng Uy Quyền (Boss)', personalityGroup: 'nu_boss', labelVi: 'Nữ Boss trầm vang, đầy khí chất', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Kore', pitchShiftCents: -210, rate: 0.89, formantLowDb: 4.2, formantPresenceDb: 2.5, emotionBias: 'hatred', profanityAffinity: 0.12, signatureSlang: 'đủ sức đối đầu chứ', laughStyle: 'cười vang quyền uy', screamStyle: 'lệnh vang chiến trường', hurtStyle: 'nghiêm giọng đáp trả', victoryStyle: 'tuyên ngôn bất bại' },
  { voiceId: 'vf_11', gender: 'female', name: 'Chi Tốc Độ', personalityGroup: 'nu_nang_dong', labelVi: 'Bình luận nhanh, không bỏ sót chi tiết', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Zephyr', pitchShiftCents: 135, rate: 1.19, formantLowDb: -0.8, formantPresenceDb: 3.5, emotionBias: 'excited', profanityAffinity: 0.18, signatureSlang: 'quá nhanh luôn', laughStyle: 'cười giòn nhanh', screamStyle: 'bắn rap pha combat', hurtStyle: 'thốt lên đầy cảm xúc', victoryStyle: 'khen liên thanh' },
  { voiceId: 'vf_12', gender: 'female', name: 'Phương Bộc Trực', personalityGroup: 'nu_ca_tinh', labelVi: 'Chị cả thẳng thắn, bảo vệ đồng đội', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Kore', pitchShiftCents: -10, rate: 1.12, formantLowDb: 1.1, formantPresenceDb: 3.6, emotionBias: 'anger', profanityAffinity: 0.25, signatureSlang: 'phải chơi đẹp chứ', laughStyle: 'cười hào phóng', screamStyle: 'hô hào khí thế', hurtStyle: 'xót cho đồng đội', victoryStyle: 'mừng cho cả nhóm' },
  { voiceId: 'vf_13', gender: 'female', name: 'Nhung Huyền Bí', personalityGroup: 'nu_lanh_lung', labelVi: 'Giọng trầm nhẹ, kể tình tiết sâu sắc', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Kore', pitchShiftCents: -140, rate: 0.93, formantLowDb: 2.8, formantPresenceDb: 2.0, emotionBias: 'hatred', profanityAffinity: 0.1, signatureSlang: 'thú vị thật đấy', laughStyle: 'cười nhẹ bí ẩn', screamStyle: 'nhấn mạnh khoảnh khắc', hurtStyle: 'trầm ngâm tiếc nuối', victoryStyle: 'khép lại đầy ấn tượng' },
  { voiceId: 'vf_14', gender: 'female', name: 'Thảo Hồi Hộp', personalityGroup: 'nu_hai_huoc', labelVi: 'Dễ đồng cảm, xem pha nguy hiểm là nín thở', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Zephyr', pitchShiftCents: 165, rate: 1.15, formantLowDb: -1.4, formantPresenceDb: 3.4, emotionBias: 'panic', profanityAffinity: 0.15, signatureSlang: 'hú hồn thật sự', laughStyle: 'cười nhẹ nhõm', screamStyle: 'kêu bất ngờ chân thật', hurtStyle: 'lo lắng cho nhân vật', victoryStyle: 'thở phào vỡ òa' },
  { voiceId: 'vf_15', gender: 'female', name: 'Lan Bền Bỉ', personalityGroup: 'nu_tu_tin', labelVi: 'Tinh thần thép, luôn tin vào pha lật kèo', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Kore', pitchShiftCents: -60, rate: 1.05, formantLowDb: 1.9, formantPresenceDb: 2.7, emotionBias: 'defiant', profanityAffinity: 0.14, signatureSlang: 'đừng vội bỏ cuộc', laughStyle: 'cười bản lĩnh', screamStyle: 'tiếp lửa cực mạnh', hurtStyle: 'kiên cường động viên', victoryStyle: 'tự hào đến phút cuối' },
  { voiceId: 'vf_16', gender: 'female', name: 'Quỳnh Bắt Nhịp', personalityGroup: 'nu_ca_khia', labelVi: 'Nhạy bén với từng cú last-hit và ks', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Zephyr', pitchShiftCents: 65, rate: 1.13, formantLowDb: -0.1, formantPresenceDb: 3.4, emotionBias: 'sarcastic', profanityAffinity: 0.18, signatureSlang: 'căn chuẩn từng giây', laughStyle: 'cười tinh quái', screamStyle: 'reo lên khi ăn mạng', hurtStyle: 'tiếc hụt pha kết liễu', victoryStyle: 'tổng kết thông số gọn' },
  { voiceId: 'vf_17', gender: 'female', name: 'Tâm Nhiệt Thành', personalityGroup: 'nu_bung_no', labelVi: 'Đam mê hết mình, truyền lửa cực tốt', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Kore', pitchShiftCents: -95, rate: 1.11, formantLowDb: 2.4, formantPresenceDb: 3.3, emotionBias: 'rage', profanityAffinity: 0.25, signatureSlang: 'chơi tới bến luôn', laughStyle: 'cười đầy nhiệt huyết', screamStyle: 'gào đầy cảm xúc', hurtStyle: 'tiếc mà vẫn cháy', victoryStyle: 'hẹn ngay trận tái đấu' },
  { voiceId: 'vf_18', gender: 'female', name: 'Mỹ Tinh Tế', personalityGroup: 'nu_ca_khia', labelVi: 'Giọng sang, bắt lỗi và cà khịa rất khéo', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Zephyr', pitchShiftCents: 100, rate: 1.08, formantLowDb: 0.2, formantPresenceDb: 3.3, emotionBias: 'sarcastic', profanityAffinity: 0.15, signatureSlang: 'nghe hơi ngại giùm', laughStyle: 'cười thanh lịch', screamStyle: 'nhận xét sắc như dao', hurtStyle: 'lắc đầu cười nhẹ', victoryStyle: 'kết màn tinh tế' },
  { voiceId: 'vf_19', gender: 'female', name: 'Ánh Song Ngữ', personalityGroup: 'nu_tinh_nghich', labelVi: 'Caster trẻ trung VI/EN năng lượng cao', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Zephyr', pitchShiftCents: 125, rate: 1.16, formantLowDb: -0.5, formantPresenceDb: 3.2, emotionBias: 'excited', profanityAffinity: 0.15, signatureSlang: 'so clean, amazing move', laughStyle: 'cười tươi tắn', screamStyle: 'reo vui rộn ràng', hurtStyle: 'bối rối đáng yêu', victoryStyle: 'chốt hạ năng lượng' },
  { voiceId: 'vf_20', gender: 'female', name: 'Huyền Thủ Lĩnh', personalityGroup: 'nu_ca_tinh', labelVi: 'Đọc bản đồ và chỉ huy giao tranh tốt', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Kore', pitchShiftCents: -120, rate: 1.02, formantLowDb: 2.8, formantPresenceDb: 2.8, emotionBias: 'confident', profanityAffinity: 0.18, signatureSlang: 'giữ nhịp nhé anh em', laughStyle: 'cười tự tin', screamStyle: 'ra lệnh dứt khoát', hurtStyle: 'ổn định tâm lý đội', victoryStyle: 'tuyên dương đồng đội' },
  { voiceId: 'vf_21', gender: 'female', name: 'Kiều Phản Đòn', personalityGroup: 'nu_thang_tinh', labelVi: 'Cực mê các pha trả kèo, lật ngược tình thế', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Kore', pitchShiftCents: -15, rate: 1.1, formantLowDb: 1.0, formantPresenceDb: 3.2, emotionBias: 'hatred', profanityAffinity: 0.2, signatureSlang: 'đợi đúng giây này', laughStyle: 'cười hào hứng', screamStyle: 'bật giọng cao trào', hurtStyle: 'chờ cơ hội trả đòn', victoryStyle: 'hả hê xứng đáng' },
  { voiceId: 'vf_22', gender: 'female', name: 'Nữ Thần Hủy Diệt (Boss)', personalityGroup: 'nu_boss', labelVi: 'Nữ Boss giọng vang uy lực', baseVoiceVi: 'vi-VN-HoaiMyNeural', baseVoiceEn: 'en-US-AriaNeural', geminiVoice: 'Kore', pitchShiftCents: -270, rate: 0.85, formantLowDb: 5.0, formantPresenceDb: 2.7, emotionBias: 'rage', profanityAffinity: 0.15, signatureSlang: 'thử trụ nổi đi', laughStyle: 'cười vang chấn động', screamStyle: 'gầm vang uy lực', hurtStyle: 'nghiêm nghị đáp trả', victoryStyle: 'khép lại đầy uy nghiêm' },
];

const MALE_VOICES = VOICE_PROFILES.filter((v) => v.gender === 'male');
const FEMALE_VOICES = VOICE_PROFILES.filter((v) => v.gender === 'female');

// Deterministic PRNG for reproducible library generation
let rngState = 0x20261221;
function rand() {
  rngState = (rngState * 1664525 + 1013904223) >>> 0;
  return rngState / 0xffffffff;
}
function pick(arr) {
  return arr[Math.floor(rand() * arr.length)];
}

// ---------------------------------------------------------------------------
// 2. 16 CATEGORIES — MATURE, AUTHENTIC, VIEWER-INTERACTIVE STREAMER COMMENTARY
//    (TOTAL = 21,500 UNIQUE LINES: 17,200 VI + 4,300 EN)
// ---------------------------------------------------------------------------
const CATEGORY_SPECS = [
  {
    id: 'taunt_insult',
    labelVi: 'Khích lệ, khiêu khích đối đầu',
    targetCount: 2000,
    events: ['PLAYER_SEE_ENEMY', 'PLAYER_ATTACK_START', 'ALLY_ARGUMENT'],
    priority: 4,
    cooldown: 3.2,
    emotions: ['anger', 'defiant', 'sarcastic', 'confident', 'hatred', 'teasing'],
    viOpeners: [
      'Nói thật với anh em,', 'Anh em nhìn pha đối đầu này đi,', 'Thú thật là tôi cũng bất ngờ,',
      'Để ý tình huống này nhé anh em,', 'Không biết anh em thấy sao chứ,', 'Hỏi thật cả nhà,',
      'Ôi anh em ơi xem kìa,', 'Phải công nhận một điều là,', 'Nãy giờ tôi cứ chờ đúng cảnh này,',
      'Thề luôn xem pha này đã mắt cực,', 'Anh em đoán xem bên nào thắng kèo này?',
      'Nhìn thái độ tự tin của hai bên kìa,', 'Coi kìa coi kìa anh em,', 'Nói không phải khen chứ,',
      'Gặp đúng đối thủ cứng cựa rồi,', 'Mở kèo solo ngay giữa sân luôn,',
      'Không còn gì để giấu nữa anh em,', 'Pha này mà thắng được thì quá nể,',
      'Để tôi xem bên kia đỡ kiểu gì,', 'Bầu không khí tự nhiên nóng hẳn lên,',
      'Nói thật tôi cũng thấy rén giùm,', 'Có ai thấy mùi combat nặng lắm rồi không?',
      'Nhịp này phải gọi là cực kỳ căng,', 'Vừa chạm mặt là không ai chịu nhường ai,'
    ],
    viCores: [
      'chẳng cần nói nhiều cứ lao thẳng vào phân thắng bại xem sao',
      'bên kia tưởng lợi thế rồi nhưng nhịp này chưa nói trước được đâu',
      'đứng đối mặt trực diện thế này mới biết ai bản lĩnh hơn',
      'lúc đầu ai cũng nghĩ kèo dễ nhưng vào trận rồi mới thấy khó nhằn',
      'một pha thử lửa thật sự xem ai đủ tỉnh táo giữ nhịp lâu hơn',
      'nếu là anh em thì pha này chọn lao lên hay chờ đồng đội tới',
      'tự tin thế thì cũng hay đấy nhưng để xem trụ nổi mấy nhịp',
      'cách mở giao tranh táo bạo kiểu này đúng chất tay chơi lớn',
      'ai giữ được cái đầu lạnh hơn trong khoảnh khắc này sẽ ăn kèo',
      'bên phòng thủ cứ tưởng yên ổn ai ngờ bị áp sát nhanh đến vậy',
      'đừng vội đánh giá sớm nhé vì nhiều trận lật kèo từ đúng pha này',
      'nhìn hai bên gườm nhau thế thôi chứ chạm phát là nổ ngay',
      'đây mới là kiểu đối đầu mà anh em hay mong chờ nhất trận',
      'một bước sẩy chân thôi là trả giá bằng cả thế trận luôn đấy',
      'chỉ cần bắt trúng sơ hở nhỏ thôi là cục diện đổi chiều tức thì',
      'bên kia đánh chắc tay thật nhưng phe mình cũng chẳng phải dạng vừa',
      'càng bị dồn vào thế khó thì những pha xử lý hay càng dễ xuất hiện',
      'nói về độ lì đòn thì hôm nay tôi phải chấm điểm mười cho pha này',
      'nhịp ép góc quá gắt khiến đối phương gần như chẳng có chỗ thở',
      'thực sự nể cách hai bên đọc bài nhau từng giây một như thế này',
      'không biết ai sẽ là người bấm nút mở màn trước trong thế trận này',
      'cái giá của một pha chủ quan ở đẳng cấp này luôn rất đắt',
      'xem tận mắt mới thấy áp lực giữa vòng vây khủng khiếp tới mức nào',
      'đôi khi chỉ một cú đánh thử thôi đã kéo cả hai phe lao vào rồi'
    ],
    viClosers: [
      'anh em chọn bên nào?', 'để lại bình luận nhé!', 'xem tiếp mới hay!',
      'không đùa được đâu!', 'đúng là kèo đỉnh!', 'quá đáng xem!',
      'căng thực sự luôn!', 'đố ai đoán chuẩn!', 'nói thật là hồi hộp!',
      'nhìn mà nín thở!', 'chơi tới bến luôn!', 'quá bản lĩnh!',
      'khó đoán quá anh em!', 'cực kỳ đáng tiền!', 'một chín một mười!',
      'xem có lật được không!'
    ],
    enLines: [
      ['Real talk, guys,', 'Be honest with me,', 'You guys seeing this?', 'Look closely at this,', 'Not gonna lie,', 'Let’s be real here,', 'Watch this standoff,', 'Honestly, chat,'],
      ['this matchup is way closer than anyone expected', 'one wrong step right here flips the whole fight', 'both sides are trading pressure like pros', 'you can feel the tension spiking every second', 'nobody is backing down an inch from this duel', 'who do you think actually comes out on top here', 'that bold opener just forced an immediate response', 'this is exactly the kind of moment we tuned in for'],
      ['drop your call below!', 'keep watching closely!', 'so intense!', 'could go either way!', 'pure nerve right there!', 'what a showdown!', 'stay locked in!', 'respect that confidence!']
    ],
    profanityHints: [0, 0, 1, 0, 1]
  },
  {
    id: 'chase_flee',
    labelVi: 'Truy đuổi, rút lui',
    targetCount: 1500,
    events: ['PLAYER_START_CHASE', 'PLAYER_TARGET_ESCAPES', 'PLAYER_CATCH_TARGET', 'PLAYER_LOW_HEALTH'],
    priority: 3,
    cooldown: 2.8,
    emotions: ['panic', 'excited', 'anger', 'rage', 'defiant', 'despair'],
    viOpeners: [
      'Ôi anh em ơi chạy kiểu gì vậy,', 'Nói thật nhìn pha rượt đuổi này,', 'Thề luôn tim tôi đập thình thịch,',
      'Ủa anh em thấy nó chạy nhanh không?', 'Khoan đã pha rút lui này quá khét,', 'Đừng chớp mắt nhé anh em,',
      'Cứu cánh nào đây anh em,', 'Gặp cảnh này chắc tôi cũng toát mồ hôi,', 'Anh em nhìn khoảng cách rút ngắn kìa,',
      'Pha này phải công nhận là lì thật,', 'Ối trời sát nút thế kia,', 'Chạy kiểu này thì đỡ sao nổi,',
      'Nãy giờ bám đuôi không rời nửa bước,', 'Thú thật tôi tưởng thoát được rồi đấy,',
      'Để ý đường thoát ở phía bên kia đi anh em,', 'Tình huống ngàn cân treo sợi tóc đây rồi,',
      'Không biết có kịp lùi về hồi máu không,', 'Anh em đoán xem có tóm kịp không?',
      'Coi cái nhịp đổi hướng gắt chưa kìa,', 'Xem mà muốn thở thay luôn anh em ạ,'
    ],
    viCores: [
      'máu còn mỏng tí xíu mà vẫn lách được qua cả đống sát thương',
      'đuổi sát sau lưng từng mét một mà không hề có dấu hiệu giảm tốc',
      'chỉ cần chậm nửa nhịp thôi là bị khóa chân ngay giữa vòng vây',
      'tận dụng địa hình để cắt tầm nhìn quả thực là xử lý quá khôn ngoan',
      'càng chạy sâu vào góc thì lại càng dễ bị ép ngược lại bất ngờ',
      'lùi về đúng lúc chưa bao giờ là hèn mà là giữ lại cơ hội lật kèo',
      'bám đuổi dai dẳng thế này đúng là cơn ác mộng cho người đang thấp máu',
      'vừa thoát khỏi cú đánh thứ nhất lại gặp ngay người chặn đường phía trước',
      'nếu vượt qua được đoạn trống này thì cơ hội sống sót sẽ sáng hơn nhiều',
      'cách giữ bình tĩnh lúc bị dồn ép như vậy thực sự rất đáng học hỏi',
      'nhìn tốc độ bứt lên ở giây cuối cùng mà thấy quá đã mắt luôn',
      'tưởng đã an toàn rời khỏi giao tranh ai ngờ đối phương vẫn đuổi tới cùng',
      'đúng là trong game hành động thì pha thoát chết sát nút luôn gây nghiện nhất',
      'chọn đường rút gọn gàng giúp cả đội có thêm thời gian quay lại hỗ trợ',
      'tôi cá là người đang chạy lúc này cũng đang nín thở từng giây một',
      'một pha đọc hướng quá tốt khiến người chạy không còn đường lách nữa',
      'đây là lý do anh em luôn phải giữ kỹ năng dịch chuyển để phòng thân',
      'từng bước chân đều tính toán rất kỹ giữa việc chạy thoát và quay đầu phản công'
    ],
    viClosers: [
      'thoát được mới tài!', 'sát nút thật sự!', 'tim muốn rớt ra ngoài!',
      'xem mà nghẹt thở!', 'anh em có thấy kịp không?', 'quá dẻo luôn!',
      'đúng chuẩn điện ảnh!', 'lì đòn hết chỗ nói!', 'căng từng giây một!',
      'ai mà chạy lại đây!', 'giữ mạng quá hay!', 'bám sát không buông!'
    ],
    enLines: [
      ['Okay, watch this chase,', 'My heart is racing here,', 'Honestly, how did they slip away?', 'Can you believe this escape?', 'No way they catch up — wait,', 'Talk about a close call,'],
      ['one tiny slip right here and this chase is completely over', 'weaving through that chaos with barely a sliver of health left', 'using the terrain like that saved them from a guaranteed knockout', 'they are refusing to give up this pursuit even across half the map', 'smart retreat right there buys enough time to reset cleanly', 'that sharp angle change totally broke the pursuer’s momentum'],
      ['what an escape!', 'so close!', 'clutch survival!', 'unbelievable pace!', 'still alive!', 'pure adrenaline!']
    ],
    profanityHints: [0, 0, 1, 0, 0]
  },
  {
    id: 'mass_brawl',
    labelVi: 'Giao tranh tổng, hỗn chiến đông người',
    targetCount: 2000,
    events: ['MASS_BATTLE_START', 'MASS_BATTLE_CHAOS', 'ARMY_CHARGE'],
    priority: 4,
    cooldown: 3.0,
    emotions: ['rage', 'excited', 'panic', 'anger', 'defiant', 'confident'],
    viOpeners: [
      'Anh em ơi loạn hết cả lên rồi,', 'Nói thật với anh em đây là cảnh điên nhất,', 'Nhìn màn hình lúc này đi anh em,',
      'Thề luôn mắt tôi không kịp theo luôn,', 'Giao tranh tổng nổ ra thật rồi anh em,', 'Có ai đếm nổi bao nhiêu người ở đây không?',
      'Ôi trời ơi đông nghịt cả một vùng trời,', 'Thú thật lâu lắm rồi mới thấy pha đông thế này,',
      'Để ý tâm giao tranh đi mọi người,', 'Không còn khoảng trống nào để né nữa rồi,',
      'Cả hai phe dồn hết lực vào giữa sân,', 'Xem combat tổng kiểu này mới đã cái nư,',
      'Nghe tiếng va chạm thôi đã thấy rần rần,', 'Anh em thấy bên nào đang giữ tuyến tốt hơn?',
      'Hỗn chiến đúng nghĩa luôn anh em ạ,', 'Tất cả dồn vào cùng một điểm nóng,',
      'Sức ép ở pha này không phải dạng vừa đâu,', 'Chỉ một giây lơ là là bị nuốt chửng ngay,',
      'Cảnh tượng này quá hoành tráng luôn anh em,', 'Không ai chịu đứng sau nhìn nữa rồi,'
    ],
    viCores: [
      'hàng chục người lao vào va chạm cùng một lúc nhìn thực sự nghẹt thở',
      'hiệu ứng kỹ năng phủ kín cả màn hình khiến người xem không rời mắt nổi',
      'mấu chốt lúc này là giữ chặt đội hình chứ tách lẻ là bị bắt ngay',
      'tuyến đầu gánh sát thương cực tốt để phía sau có khoảng trống xả chiêu',
      'giữa một rừng hiệu ứng thế này mà vẫn chọn đúng mục tiêu thì quá hay',
      'nhìn vòng vây cứ siết dần lại mà thấy áp lực thay cho người trong cuộc',
      'một pha tràn lên đồng loạt đẩy hoàn toàn thế chủ động sang phía bên kia',
      'không có bất kỳ chỗ đứng an toàn nào khi cả bản đồ đang nóng rực lên',
      'bên nào kiểm soát nhịp giao tranh bình tĩnh hơn sẽ gom trọn lợi thế',
      'chỉ cần một pha mở góc đẹp giữa đám đông này là quét sạch cả tuyến',
      'âm thanh va chạm dồn dập nghe sướng tai thực sự đúng chất đại chiến',
      'một trong những pha hỗn chiến đáng nhớ nhất từ đầu trận tới giờ',
      'cả hai cánh đều đang giằng co từng mét đất không ai chịu nhường bước',
      'xem góc máy từ trên cao mới thấy quy mô trận đánh này lớn cỡ nào',
      'nhiều tình huống bất ngờ nổ ra cùng lúc khiến cục diện đổi liên tục',
      'đội hình nào giữ được người bọc lót phía sau sẽ sống sót tới cuối pha',
      'ai nói đánh đông là loạn chứ nhìn cách họ phối hợp vẫn rất sắc nét',
      'máu hai bên tụt đều như nhau khiến người xem hồi hộp đến giây cuối',
      'pha tranh chấp khu vực trung tâm này quyết định luôn nửa thế trận',
      'không biết sau cơn bão này thì bên nào còn đứng vững trên sân nữa'
    ],
    viClosers: [
      'mãn nhãn thật sự!', 'đông nghẹt thở luôn!', 'ai trụ lại cuối cùng đây?',
      'quá cháy anh em ơi!', 'giữ vững đội hình nhé!', 'không rời mắt nổi!',
      'xem sướng con mắt!', 'cục diện quá căng!', 'quá khốc liệt!',
      'đúng chất đại chiến!', 'nghẹt thở từng giây!', 'bùng nổ toàn tập!'
    ],
    enLines: [
      ['Look at this screen right now,', 'Honestly, this brawl is massive,', 'Can you keep track of all this?', 'Total teamfight right here,', 'Real talk, this is peak action,', 'Watch the center of the map,'],
      ['dozens of fighters colliding at once with zero room to breathe', 'whichever squad holds formation through this storm wins the fight', 'one well-timed area skill right now changes everything on the board', 'the frontline is soaking insane pressure so the backline can swing free', 'it is impossible to look away when the whole arena lights up like this', 'both teams are pouring everything they have into this single clash'],
      ['pure spectacle!', 'so loud and intense!', 'who survives this?', 'keep watching!', 'absolute chaos!', 'massive energy!']
    ],
    profanityHints: [0, 0, 1, 0, 1]
  },
  {
    id: 'boss_fight',
    labelVi: 'Đánh Boss lớn',
    targetCount: 2000,
    events: ['BOSS_SPAWN', 'BOSS_ROAR', 'BOSS_ATTACK', 'BOSS_RAGE', 'BOSS_LOW_HEALTH', 'BOSS_DEFEATED'],
    priority: 2,
    cooldown: 2.5,
    emotions: ['panic', 'rage', 'excited', 'defiant', 'anger', 'celebration'],
    viOpeners: [
      'Anh em nhìn con Boss kia đi,', 'Nói thật con Boss này khó nhằn thật,', 'Khoan đã Boss vừa đổi trạng thái rồi,',
      'Cẩn thận vùng đỏ anh em ơi,', 'Thề luôn kích thước con này quá áp đảo,', 'Giây phút quyết định với con Boss đây rồi,',
      'Ôi trời một cú quét của nó quá rát,', 'Anh em thấy thanh máu Boss tụt chưa?', 'Đừng đứng gần lúc nó gồng chiêu nhé,',
      'Thú thật pha né vừa rồi quá đẹp mắt,', 'Boss bắt đầu nổi nóng thật rồi anh em,', 'Có ai đoán được nó sắp tung chiêu gì không?',
      'Nãy giờ đánh mệt bở hơi tai rồi đấy,', 'Pha dồn sát thương vào Boss quá chuẩn,', 'Sắp chạm mốc kết liễu rồi mọi người ơi,',
      'Không ngờ con Boss lại biến hóa nhanh thế,', 'Phải giữ khoảng cách thật tỉnh táo nhé,', 'Đúng là trận đánh Boss đáng nhớ nhất,',
      'Nhìn nó gầm lên là biết sắp có biến rồi,', 'Anh em cổ vũ xem có hạ gục kịp không!'
    ],
    viCores: [
      'chỉ cần một pha đứng sai vị trí thôi là lãnh trọn đòn diện rộng ngay',
      'mỗi lần thanh máu tụt xuống ngưỡng mới là nhịp đánh của nó lại gắt hơn',
      'phải chia đều người thu hút và người gây sát thương thì mới dễ thở được',
      'tầm đánh của nó rộng đến mức vừa chạy ra ngoài rìa vẫn suýt bị sượt',
      'đúng là không thể coi thường dù chỉ còn một phần nhỏ thanh máu cuối cùng',
      'giữ bình tĩnh đọc động tác tay trước khi nó tung chiêu sẽ cứu cả đội',
      'pha phối hợp vừa rồi phá giáp con Boss gọn gàng đến bất ngờ luôn',
      'sát thương của nó thực sự quá lớn nên né trước rồi phản công sau là chuẩn nhất',
      'bầu không khí căng như dây đàn khi hai con Boss cùng xuất hiện một lúc',
      'cả đội đã dồn hết sức vào pha này rồi chỉ mong đừng sẩy chân giây cuối',
      'khoảnh khắc hạ gục xong con Boss lớn luôn là cảm giác sướng nhất game',
      'ai đang giữ vai trò thu hút đòn đánh phải nói là bản lĩnh cực kỳ cao',
      'đợi nó hồi chiêu xong là cơ hội vàng để cả nhóm áp sát dồn sát thương',
      'một pha lao vào kết liễu quá đúng thời điểm không để nó kịp hồi máu',
      'trận này đòi hỏi cả kỹ năng cá nhân lẫn sự ăn ý cực cao của cả đội',
      'nhìn góc máy sát người con Boss mới cảm nhận hết độ đồ sộ của nó',
      'chiến thắng con Boss này chắc chắn sẽ tạo ra bước ngoặt cực lớn cho trận',
      'mọi người đều đang nín thở chờ xem cú dứt điểm cuối cùng có chuẩn không'
    ],
    viClosers: [
      'cố lên sắp xong rồi!', 'né kịp là quá hay!', 'quá áp lực anh em!',
      'dứt điểm thôi!', 'một pha quá xuất sắc!', 'căng thẳng tột độ!',
      'không được chủ quan!', 'thở phào nhẹ nhõm!', 'quá xứng đáng!',
      'làm tốt lắm anh em!', 'đúng là trùm cuối!', 'nín thở thật sự!'
    ],
    enLines: [
      ['Look at the size of this boss,', 'Be honest, that swing looked brutal,', 'Watch the telegraph carefully,', 'Boss is entering rage phase,', 'We are so close to finishing this,', 'Stay sharp on this mechanic,'],
      ['one careless step into that red zone and half the team drops', 'it hits way harder once its health bar enters the final stretch', 'smart spacing lets everyone keep dealing steady damage safely', 'they finally cracked its armor open right when it mattered most', 'bringing down a boss like this takes real patience and teamwork', 'that dodge timing right before the slam was super clean'],
      ['dodge now!', 'almost down!', 'what a raid fight!', 'burn it down!', 'keep your focus!', 'huge takedown!']
    ],
    profanityHints: [0, 0, 1, 0, 0]
  },
  {
    id: 'ally_call',
    labelVi: 'Phối hợp, gọi đồng đội',
    targetCount: 1500,
    events: ['ALLY_CALL_HELP', 'ALLY_RESCUE', 'ALLY_ABANDONED'],
    priority: 1,
    cooldown: 2.6,
    emotions: ['panic', 'anger', 'excited', 'confident', 'despair', 'defiant'],
    viOpeners: [
      'Đồng đội ơi để ý bên này,', 'Cảm ơn pha bọc lót vừa rồi nhé,', 'Anh em thấy tinh thần đồng đội chưa?',
      'Nói thật có đồng đội ăn ý sướng hẳn,', 'Pha quay lại cứu người quá đẹp luôn,', 'Phối hợp nhịp này chuẩn không cần chỉnh,',
      'May mà có người tới kịp lúc đấy,', 'Nếu không có pha chắn đòn vừa rồi,', 'Anh em gọi nhau đi sát vào nhé,',
      'Đây mới là lý do nên chơi cùng tổ đội,', 'Một pha chia người quá thông minh,', 'Hỗ trợ đúng một giây thôi là đổi cục diện,',
      'Ai cũng hiểu ý nhau không cần nói nhiều,', 'Nhìn cách họ che chắn cho nhau kìa,', 'Bị bỏ lại một mình pha đó hơi căng đấy,',
      'Lùi lại một nhịp chờ anh em lên kịp,', 'Tín hiệu gọi viện trợ kịp thời thật sự,', 'Đúng là đồng đội chất lượng có khác,'
    ],
    viCores: [
      'cánh trái đang bị ép khá nặng nên cần thêm người sang chia lửa ngay',
      'một người thu hút phía trước còn người kia vòng sau khóa đường rút',
      'lao vào giữa vòng vây kéo đồng đội ra an toàn đúng là quá nghĩa khí',
      'đừng tách đội hình quá xa vì bị bắt lẻ ở giai đoạn này rất nguy hiểm',
      'chỉ cần giữ thêm vài giây nữa thôi là viện binh sẽ tràn tới kịp lúc',
      'cách nhường nhau khoảng trống để tung combo ăn ý thật sự đáng ngưỡng mộ',
      'nếu ai cũng chủ động quan sát bản đồ nhỏ thì đội hình sẽ cực kỳ vững',
      'pha cứu nguy ở ngưỡng máu thấp thế kia xứng đáng nhận điểm mười tuyệt đối',
      'cùng tiến cùng lùi mới là chìa khóa giúp trụ vững trước đám đông đối thủ',
      'nhờ sự phối hợp nhịp nhàng nên pha khó tưởng thua lại thành thắng gọn',
      'đôi khi một cú hỗ trợ đúng lúc còn giá trị hơn cả một mạng hạ gục nữa',
      'người giữ tuyến sau đang làm rất tốt nhiệm vụ bảo vệ cho cả đội hình',
      'anh em cứ bám sát đội trưởng mà di chuyển là an toàn hơn nhiều đấy',
      'phản ứng đồng bộ kiểu này làm đối phương không biết phải nhắm vào ai',
      'cảm giác có người luôn sẵn sàng đỡ lưng mình thật sự rất yên tâm',
      'giao tranh kéo dài mà cả nhóm vẫn giữ được sự kết nối quá tốt'
    ],
    viClosers: [
      'quá ăn ý luôn!', 'cảm ơn pha cứu kịp!', 'đồng đội đỉnh thật!',
      'giữ vững kết nối nhé!', 'hợp sức là thắng!', 'chuẩn bài quá rồi!',
      'tuyệt vời cả đội!', 'không bỏ rơi nhau!', 'xem mà ấm lòng!',
      'vào việc ngay!', 'bám sát nhau đi!', 'làm lại quá đẹp!'
    ],
    enLines: [
      ['Great backup right there,', 'Stick together, team,', 'Watch how cleanly they covered that,', 'Clutch rescue incoming,', 'Honest question — how good was that peel?', 'That teamwork just saved the play,'],
      ['one teammate takes the front while the other flanks around cleanly', 'never underestimate how far a single timely shield can carry a fight', 'splitting up right here gives the enemy free picks so stay grouped', 'jumping straight into danger to save an ally always gets respect', 'two more seconds of stalling buys enough time for the whole squad', 'that kind of instant coordination is why team games feel so good'],
      ['clean teamwork!', 'right on time!', 'stay grouped!', 'huge save!', 'well played together!', 'got your back!']
    ],
    profanityHints: [0, 0, 0, 0, 1]
  },
  {
    id: 'revenge_provoke',
    labelVi: 'Trả kèo, tái đấu đầy duyên nợ',
    targetCount: 1500,
    events: ['PLAYER_SEE_ENEMY', 'ALLY_ARGUMENT', 'PLAYER_KILL_ENEMY'],
    priority: 4,
    cooldown: 3.4,
    emotions: ['hatred', 'rage', 'anger', 'defiant', 'sarcastic', 'confident'],
    viOpeners: [
      'Lại gặp đúng đối thủ lúc nãy rồi,', 'Pha trả kèo này chờ nãy giờ anh em,', 'Nói thật kèo này rất có duyên nợ,',
      'Để xem lần tái đấu này có khác không,', 'Cuối cùng cũng đối mặt sòng phẳng rồi,', 'Nhớ pha bị đánh úp hồi nãy không anh em?',
      'Cơ hội gỡ gạc điểm số tới rồi đây,', 'Hôm nay phải giải quyết dứt điểm kèo này,', 'Gặp lại nhau giữa trận căng thế này,',
      'Lần trước lỡ tay chứ lần này nghiêm túc,', 'Không trốn được nữa rồi nha,', 'Nãy giờ khán giả cũng mong cảnh này lắm,',
      'Để xem bên nào nhớ bài lâu hơn,', 'Đúng kiểu phim hành động khi gặp lại đối thủ cũ,', 'Kèo gỡ hòa đã sẵn sàng rồi anh em,',
      'Chạm trán lần hai bao giờ cũng hấp dẫn hơn,'
    ],
    viCores: [
      'lần trước thua sát nút nên lần này từng động tác đều cẩn thận hơn hẳn',
      'bắt gặp đúng người vừa hạ mình thì tinh thần tập trung tăng gấp đôi ngay',
      'không có bất ngờ từ phía sau nữa lần này hai bên nhìn thẳng vào mắt nhau',
      'món nợ điểm số từ đầu trận cuối cùng cũng tìm được cơ hội thanh toán gọn',
      'nhìn cách chủ động tiến lên thôi là biết quyết tâm gỡ kèo cao cỡ nào',
      'lần chạm trán trước đã lộ hết thói quen di chuyển nên lần này dễ đoán hơn',
      'chiến thắng một pha trả kèo luôn mang lại cảm giác thỏa mãn hơn bình thường',
      'nhiều khi chỉ một pha thắng ngược lại đối thủ cũ đã đủ lấy lại toàn bộ tự tin',
      'cả hai đều hiểu rõ sức mạnh của nhau nên không ai dám đánh lỏng tay cả',
      'xử lý gọn gàng pha này là coi như sòng phẳng hoàn toàn chẳng còn gì để nói',
      'nếu là anh em thì gặp lại người vừa hạ mình có lao vào ngay không',
      'cục diện đổi chiều rõ rệt khi người từng thất thế nay đã nắm quyền chủ động',
      'cái hay của trận đấu dài là luôn có cơ hội để sửa sai và khẳng định lại',
      'pha đối mặt này quá giàu cảm xúc đúng kiểu câu chuyện mà người xem thích'
    ],
    viClosers: [
      'trả kèo ngọt lịm!', 'lần này sòng phẳng nhé!', 'quá hả hê luôn!',
      'xứng đáng một tràng pháo tay!', 'hòa vốn rồi đó!', 'đúng như chờ đợi!',
      'gỡ lại quá đẹp!', 'không còn gì để chê!', 'tái đấu cực cháy!',
      'kịch bản quá hay!', 'giải quyết gọn gàng!', 'đỉnh cao cảm xúc!'
    ],
    enLines: [
      ['Oh, they met again,', 'Rematch time, guys,', 'You know they remembered that last fight,', 'Here is the payback moment,', 'Finally facing off head-to-head,', 'Talk about unfinished business,'],
      ['losing that earlier clash clearly sharpened every move this time around', 'no sneak attack from behind now just a straight-up skill check', 'winning back that matchup instantly flips the whole team’s momentum', 'both players already read each other’s habits so every feint matters', 'getting a clean rematch win always feels twice as satisfying', 'this storyline alone makes the entire match worth watching'],
      ['sweet payback!', 'even score now!', 'clean rematch!', 'earned every bit!', 'what a turnaround!', 'settled fairly!']
    ],
    profanityHints: [0, 0, 1, 0, 0]
  },
  {
    id: 'hurt_pain',
    labelVi: 'Phản ứng trúng đòn, sát thương cao',
    targetCount: 1200,
    events: ['PLAYER_GET_HIT', 'PLAYER_LOW_HEALTH'],
    priority: 4,
    cooldown: 2.2,
    emotions: ['pain', 'anger', 'panic', 'rage', 'despair', 'defiant'],
    viOpeners: [
      'Ui pha đó đau thật sự anh em,', 'Ối giời nhìn thanh máu tụt kìa,', 'Nói thật đòn vừa rồi quá nặng tay,',
      'May mà chưa nằm xuống luôn đấy,', 'Cú đánh này thấm tận xương rồi anh em,', 'Bị bắt trúng góc hở mất rồi,',
      'Gắt quá pha đó đỡ không kịp,', 'Thú thật tôi cũng giật mình thay,', 'Máu tụt nhanh như vậy mà vẫn đứng được,',
      'Ui giời sát thương nổ to bất ngờ,', 'Phải lùi ra thở một nhịp thôi anh em,', 'Lãnh trọn combo rồi mà chưa chịu gục,'
    ],
    viCores: [
      'một đòn trúng chuẩn vào điểm yếu làm cả lớp giáp mỏng đi trông thấy',
      'đúng lúc vừa dùng xong kỹ năng né thì lại bị đòn khác đập thẳng vào',
      'phải công nhận lượng sát thương ở giai đoạn này quá đáng sợ luôn',
      'chậm thêm nửa giây thôi chắc chắn đã phải nằm lại giữa sân rồi',
      'đứng vững được sau cú va chạm mạnh như thế chứng tỏ độ lì không vừa',
      'bị đánh đau nhưng ánh mắt vẫn hướng về mục tiêu sẵn sàng phản đòn ngay',
      'nếu có người bơm máu kịp lúc này thì vẫn còn nguyên cơ hội quay lại',
      'rút ra bài học nhỏ là đừng bao giờ đứng cố định khi đối phương đang sạc chiêu',
      'mất khá nhiều máu rồi nhưng thế trận vẫn chưa hề kết thúc đâu anh em',
      'giữ cái đầu tỉnh táo sau khi trúng đòn nặng là điều khó nhất lúc này'
    ],
    viClosers: [
      'suýt thì bay màu!', 'rát thật sự luôn!', 'giữ bình tĩnh nhé!',
      'phải cẩn thận hơn!', 'may còn kịp thở!', 'cố trụ lại nào!',
      'còn sống là còn cơ hội!', 'đau điếng người!', 'lùi lại một nhịp!',
      'bền bỉ quá!', 'quá nguy hiểm!', 'thót tim luôn!'
    ],
    enLines: [
      ['Oof, that hit hard,', 'Look at that health bar drop,', 'Ouch, caught right on the recovery,', 'Honestly surprised they survived that,', 'That damage spike was no joke,', 'Rough timing on that dodge,'],
      ['one clean combo just chunked away half their armor in a blink', 'taking that much burst and still staying composed is impressive', 'time to step back reset and look for a cleaner angle', 'a split second slower and that would have been an instant knockout', 'that is the exact risk of committing too early in a tight fight'],
      ['shake it off!', 'barely hanging on!', 'back up briefly!', 'still in the fight!', 'close call!', 'brutal hit!']
    ],
    profanityHints: [0, 0, 1, 0, 0]
  },
  {
    id: 'death_revive',
    labelVi: 'Hạ màn, thất bại, hồi sinh trở lại',
    targetCount: 800,
    events: ['PLAYER_DEATH', 'PLAYER_REVIVE', 'DEFEAT'],
    priority: 3,
    cooldown: 3.5,
    emotions: ['despair', 'rage', 'anger', 'hatred', 'defiant', 'excited'],
    viOpeners: [
      'Tiếc quá chỉ thiếu đúng một chút,', 'Quay trở lại rồi anh em ơi,', 'Thua một pha chưa nói lên điều gì,',
      'Nói thật pha ngã xuống vừa rồi hơi đáng tiếc,', 'Cơ hội làm lại vừa mở ra rồi,', 'Thử lại lần nữa với cái đầu lạnh hơn,',
      'Đứng dậy đi tiếp nào anh em,', 'Gục xuống lúc đối thủ còn tí máu tiếc thật,', 'Đúng là trận đấu không bao giờ thiếu bất ngờ,',
      'Hồi sinh xong là nhịp trận nóng lại ngay,'
    ],
    viCores: [
      'nhiều khi chỉ thua đúng một nhịp phản xạ nhưng tinh thần thì không hề giảm',
      'hôm nay tạm nhường lợi thế một chút nhưng vòng sau sẽ đánh chặt chẽ hơn',
      'quan trọng nhất là rút ra được lỗi ở pha vừa rồi để lần sau không lặp lại',
      'trở lại đầy đủ máu và năng lượng thế này là có thể đảo ngược tình thế',
      'bị đánh hội đồng nên nằm xuống cũng dễ hiểu nhưng lần này sẽ chọn vị trí khôn hơn',
      'thất bại ngắn hạn chỉ giúp pha chiến thắng sau đó trở nên ngọt ngào hơn thôi',
      'cảm giác quay lại chiến trường giữa lúc mọi thứ đang cao trào thật sự rất đã',
      'anh em thấy pha hồi sinh này có kịp tạo nên màn lật kèo đẹp mắt không'
    ],
    viClosers: [
      'làm lại nhé anh em!', 'tiếc hùi hụi!', 'đừng vội nản lòng!',
      'trận đấu vẫn còn dài!', 'quay lại cực chất!', 'cơ hội vẫn còn!',
      'tập trung cao độ!', 'hẹn pha sau đẹp hơn!', 'không bỏ cuộc!',
      'bắt đầu lại nào!'
    ],
    enLines: [
      ['Ah, just missed it,', 'Back in the action,', 'Tough fall right there,', 'Round two starts right now,', 'Honestly, that was so close,', 'Shaking it off cleanly,'],
      ['going down with the opponent at one tiny sliver always stings', 'resetting quickly matters way more than dwelling on one mistake', 'back at full strength and looking much sharper on the re-entry', 'every comeback starts with keeping your cool after a rough loss'],
      ['reset and go again!', 'not over yet!', 'fresh chance!', 'stay focused!', 'eyes forward!']
    ],
    profanityHints: [0, 0, 0, 0, 0]
  },
  {
    id: 'kill_steal',
    labelVi: 'Tranh công, pha kết liễu bất ngờ',
    targetCount: 1000,
    events: ['ALLY_STEAL_KILL', 'PLAYER_KILL_ENEMY', 'ALLY_ARGUMENT'],
    priority: 4,
    cooldown: 3.0,
    emotions: ['anger', 'sarcastic', 'excited', 'teasing', 'defiant', 'rage'],
    viOpeners: [
      'Ủa anh em thấy pha ăn mạng vừa rồi không?', 'Nói thật pha kết liễu đó nhanh quá mức,', 'Nhìn bảng sát thương đi rồi mới thấy buồn cười,',
      'Cảm ơn đồng đội đã dọn sạch giúp nhé,', 'Pha căn giờ cuối cùng quá đỉnh luôn,', 'Đánh từ đầu tới cuối xong người khác chốt hạ,',
      'Bó tay nhưng miễn cả đội thắng là vui rồi,', 'Ai bảo chậm tay nửa giây chi đâu,', 'Tình huống tranh công kinh điển của mọi tựa game,',
      'Thú thật pha này xem mà cười nghiêng ngả,'
    ],
    viCores: [
      'người trước kéo máu xuống còn đúng một giọt rồi người sau nhẹ nhàng kết thúc',
      'miễn là mục tiêu nằm xuống đúng lúc cho cả đội thì ai ghi điểm cũng được',
      'xem lại tổng sát thương gây ra mới thấy đóng góp thật sự nằm ở đâu',
      'nhanh tay hơn đúng một nhịp thôi là tên đã hiện ngay trên bảng thông báo rồi',
      'trong lúc hỗn loạn thì ai tiện tay tung đòn cuối là ăn trọn chiến công thôi',
      'nếu là anh em trong trận chắc cũng vừa tiếc vừa bật cười vì pha này',
      'dù ai kết liễu đi nữa thì pha phối hợp hạ gục này vẫn quá gọn gàng',
      'căn được sát thương cuối cùng sát nút như vậy cũng là một kỹ năng đấy chứ'
    ],
    viClosers: [
      'ai cũng có phần!', 'căn giờ chuẩn phết!', 'miễn thắng là vui!',
      'xem mà bật cười!', 'chậm đúng nửa giây!', 'đóng góp mới là chính!',
      'bỏ qua cho vui nhé!', 'đúng kiểu đồng đội thân!'
    ],
    enLines: [
      ['Haha, look at that last hit,', 'Talk about perfect timing,', 'Classic team-game moment right there,', 'Check the damage chart after that,', 'Well, a win is a win,', 'Wait — who actually got the credit?'],
      ['doing ninety percent of the work while a teammate taps in the finish', 'as long as the target drops cleanly it is still a huge win for the squad', 'landing that final blow by a fraction of a second is honestly hilarious', 'everyone contributed to that takedown so no hard feelings on the scoreboard'],
      ['clean finish anyway!', 'too quick!', 'funny timing!', 'team effort!', 'scoreboard laughs!']
    ],
    profanityHints: [0, 0, 0, 0, 0]
  },
  {
    id: 'skills_ultimate',
    labelVi: 'Tuyệt kỹ, chuỗi combo mãn nhãn',
    targetCount: 1200,
    events: ['PLAYER_ATTACK_START', 'PLAYER_SPIN_ATTACK', 'PLAYER_ATTACK_HIT'],
    priority: 3,
    cooldown: 2.8,
    emotions: ['excited', 'confident', 'rage', 'defiant', 'anger'],
    viOpeners: [
      'Khoan đã anh em xem chiêu này đi,', 'Pha bung chiêu cuối này quá đúng lúc,', 'Thề luôn hiệu ứng đẹp rụng rời,',
      'Nói thật tôi nổi hết da gà với combo này,', 'Cả màn hình bùng sáng luôn anh em ơi,', 'Đúng giây phút không ai ngờ tới,',
      'Nhìn lượng sát thương nhảy lên kìa,', 'Đây mới là khoảnh khắc đỉnh nhất trận,', 'Canh chiêu chuẩn tới từng tích tắc,',
      'Chơi quả chiêu diện rộng quá khét luôn,'
    ],
    viCores: [
      'quét gọn một vòng rộng khiến cả đám đối thủ không kịp phản ứng lại',
      'dồn toàn bộ nhịp đánh vào đúng khoảnh khắc đối phương đang sơ hở nhất',
      'hiệu ứng ánh sáng và âm thanh kết hợp lại tạo ra một cảnh tượng quá mãn nhãn',
      'chờ đúng lúc nhiều mục tiêu đứng sát nhau mới bung tuyệt kỹ quả là quá tỉnh táo',
      'một chuỗi nối chiêu mượt mà khiến người xem chỉ biết ngồi gật gù thán phục',
      'giữ chiêu lâu thế hóa ra là để chờ đúng một pha định đoạt thế trận này',
      'chấn động sau cú va chạm mạnh đến mức cả khu vực trung tâm như rung lên',
      'không hề phung phí một giây nào tất cả đều chuẩn xác như được tập sẵn từ trước'
    ],
    viClosers: [
      'quá cháy màn hình!', 'mượt không tì vết!', 'xem đi xem lại vẫn sướng!',
      'chuẩn bài thật sự!', 'đỉnh cao xử lý!', 'sát thương quá đã!',
      'đúng lúc cực kỳ!', 'cắt làm clip ngay!'
    ],
    enLines: [
      ['Oh, watch this ultimate,', 'Timing on that skill was unreal,', 'That combo looked so clean,', 'Full screen just lit up,', 'Real talk, that burst was massive,', 'Wait for the payoff right here,'],
      ['holding that finisher until everyone clumped up paid off big time', 'seamless chain from start to finish with zero wasted movement', 'one massive area blast completely cracked open their entire defense', 'the visual punch and impact on that hit are seriously impressive'],
      ['massive burst!', 'so satisfying!', 'highlight clip!', 'picture perfect!', 'huge impact!']
    ],
    profanityHints: [0, 0, 1, 0, 0]
  },
  {
    id: 'fly_jump_dash',
    labelVi: 'Bay lượn, nhào lộn, né chiêu nhanh',
    targetCount: 1000,
    events: ['PLAYER_JUMP', 'PLAYER_FLY', 'PLAYER_DASH', 'PLAYER_DODGE'],
    priority: 5,
    cooldown: 3.1,
    emotions: ['excited', 'confident', 'teasing', 'sarcastic', 'anger'],
    viOpeners: [
      'Ôi pha né đó mượt quá anh em,', 'Bay vút lên không trung luôn kìa,', 'Tốc độ di chuyển đúng là chóng mặt,',
      'Nói thật tôi còn không theo kịp đường bay,', 'Lướt qua đúng trong tích tắc luôn,', 'Anh em thấy pha đổi góc trên không chưa?',
      'Nhào lộn né trọn vẹn luôn mới đỉnh,', 'Cái nhịp phản xạ này phải gọi là quá nhạy,', 'Lên cao để chọn góc tấn công quá thông minh,',
      'Biến mất rồi lại xuất hiện ngay sau lưng,'
    ],
    viCores: [
      'lợi dụng chiều cao để né toàn bộ đòn dưới đất rồi bất ngờ bổ ngược xuống',
      'một pha lướt ngang sát nút khiến đòn đánh của đối thủ chỉ trúng khoảng không',
      'chuyển động liên tục làm đối phương rất khó căn chính xác điểm rơi của kỹ năng',
      'không chiến trên tầng cao thế này nhìn vừa đẹp mắt vừa cực kỳ khó chịu',
      'tốc độ phản xạ nhanh đến mức vừa thấy tín hiệu nguy hiểm đã kịp thoát ra rồi',
      'giữ nhịp di chuyển linh hoạt luôn là chìa khóa sống còn trong pha đông người',
      'cú tiếp đất kết hợp đòn đánh tiếp theo liền mạch như thể không có độ trễ nào',
      'nếu là tôi ở góc đó chắc chắn đã ăn trọn rồi mà họ vẫn lách được'
    ],
    viClosers: [
      'nhanh như chớp!', 'né quá đỉnh!', 'bay quá đẹp!',
      'phản xạ thần sầu!', 'không chạm nổi luôn!', 'mượt mà cực kỳ!',
      'xử lý quá khéo!', 'đúng là tốc độ cao!'
    ],
    enLines: [
      ['Look at that air control,', 'Smooth dodge right there,', 'Too fast to pin down,', 'Check out that vertical play,', 'Cleanest sidestep of the match,', 'Moving like lightning,'],
      ['taking the fight high into the air forces everyone else to guess blind', 'slipping cleanly past that combo without taking a single scratch', 'diving straight back down at full speed creates instant surprise pressure', 'constant motion like this makes landing skillshots nearly impossible'],
      ['super slick!', 'missed by inches!', 'lightning fast!', 'pure agility!', 'clean movement!']
    ],
    profanityHints: [0, 0, 0, 0, 0]
  },
  {
    id: 'siege_war',
    labelVi: 'Công thành, tranh cứ điểm lớn',
    targetCount: 1000,
    events: ['SIEGE_GATE_BREAK', 'ARMY_CHARGE', 'MASS_BATTLE_START'],
    priority: 2,
    cooldown: 3.0,
    emotions: ['rage', 'excited', 'confident', 'anger', 'defiant'],
    viOpeners: [
      'Cánh cổng đang lung lay lắm rồi anh em,', 'Pha tổng công kích bắt đầu thật rồi,', 'Nói thật thế trận công thành này quá căng,',
      'Tuyến phòng thủ bắt đầu có khe hở rồi,', 'Anh em nhìn cả đội hình tràn lên kìa,', 'Chỉ còn một bước nữa là vào tới trung tâm,',
      'Phía thủ đang chống trả cực kỳ kiên cường,', 'Nhịp đẩy này phải gọi là quá áp lực,', 'Bước ngoặt của cả chiến dịch nằm ngay đây,',
      'Mỗi mét đất lúc này đều quý như vàng,'
    ],
    viCores: [
      'phá được chốt chặn phía trước rồi là toàn bộ áp lực sẽ dồn thẳng vào trong',
      'bên công dồn hết sức phá rào trong khi bên thủ cố giữ từng giây một',
      'nếu giữ vững được cứ điểm này đến cuối giờ thì cục diện gần như an bài',
      'cách mở thêm cánh thứ hai để kéo giãn đội hình phòng thủ thực sự rất bài bản',
      'trong trận đánh lớn thế này thì mục tiêu vẫn quan trọng hơn cả số mạng hạ gục',
      'ngay khi phòng tuyến nứt ra là đợt tràn lên tiếp theo diễn ra cực kỳ nhanh gọn',
      'cả hai phe đều đã dốc toàn lực không ai muốn nhường lại vị trí then chốt này',
      'xem công thành quy mô lớn thế này đúng là có không khí rất riêng'
    ],
    viClosers: [
      'cổng sắp vỡ rồi!', 'tấn công dồn dập!', 'giữ vững cứ điểm!',
      'chiến thuật quá hay!', 'sắp đổi chủ rồi!', 'quyết định trận đấu!',
      'cực kỳ gay cấn!', 'tiến lên mạnh mẽ!'
    ],
    enLines: [
      ['That gate is cracking,', 'Massive push coming in,', 'Defenders are holding strong,', 'Breach moment right here,', 'Watch this objective fight,', 'This decides the map,'],
      ['once that front barrier drops the defenders have almost nowhere left to stall', 'smart flanking pressure splits the defense wide open right on cue', 'in matches this big objectives always outweigh chasing random kills', 'pouring units through the breach keeps the momentum rolling nonstop'],
      ['push through!', 'hold the line!', 'key objective!', 'huge breakthrough!', 'all in now!']
    ],
    profanityHints: [0, 0, 1, 0, 0]
  },
  {
    id: 'victory_celebrate',
    labelVi: 'Chiến thắng, tổng kết cùng người xem',
    targetCount: 800,
    events: ['VICTORY', 'BOSS_DEFEATED'],
    priority: 2,
    cooldown: 3.5,
    emotions: ['celebration', 'excited', 'confident', 'sarcastic', 'teasing'],
    viOpeners: [
      'Xong rồi anh em ơi quá đã luôn,', 'Một trận đấu xứng đáng điểm mười,', 'Nói thật xem xong trận này vẫn còn sướng,',
      'Cảm ơn anh em đã theo dõi tới phút cuối,', 'Cuối cùng thì chiến thắng cũng gọi tên họ,', 'Quả thật không uổng công chờ đợi chút nào,',
      'Khép lại trận đấu quá đẹp mắt,', 'Anh em thấy pha nào ấn tượng nhất hôm nay?', 'Thắng kiểu thuyết phục thế này mới vui,',
      'Thở phào nhẹ nhõm sau từng phút căng thẳng,'
    ],
    viCores: [
      'từ lúc mở màn tới giây kết thúc không có phút nào là hết bất ngờ cả',
      'cả đội đã giữ vững được tinh thần tốt ngay cả ở những giai đoạn khó khăn nhất',
      'chiến thắng này hoàn toàn đến từ sự ăn ý và bản lĩnh xử lý ở thời điểm vàng',
      'nếu anh em thích kiểu trận đấu kịch tính như thế này nhớ để lại ý kiến nhé',
      'một màn trình diễn quá trọn vẹn cả về kỹ năng cá nhân lẫn chiến thuật đồng đội',
      'những pha lật kèo giữa trận thực sự đã làm nên cảm xúc khó quên cho tất cả',
      'tôn trọng cả hai bên vì đã cống hiến một trận đấu quá nhiều khoảnh khắc hay',
      'lưu lại trận này xem lại chắc vẫn thấy đã mắt như lần đầu vậy'
    ],
    viClosers: [
      'chúc mừng nhé!', 'quá mãn nhãn!', 'hẹn trận tiếp theo!',
      'bình luận pha hay nhất nha!', 'xứng đáng vô địch!', 'đỉnh của chóp!',
      'cảm ơn cả nhà!', 'trọn vẹn cảm xúc!'
    ],
    enLines: [
      ['What a finish, everyone,', 'Well deserved win right there,', 'Honestly, that was such a great match,', 'Thanks for hanging out through that one,', 'Clean way to close it out,', 'Pure satisfaction at the end,'],
      ['keeping their composure under pressure really made the difference late', 'both sides delivered nonstop highlights from the opening minute to the buzzer', 'that final push sealed a comeback nobody saw coming ten minutes ago', 'drop your favorite play from this match in the comments below'],
      ['GGs all around!', 'unforgettable match!', 'see you next round!', 'well played!', 'total classic!']
    ],
    profanityHints: [0, 0, 0, 0, 0]
  },
  {
    id: 'comedy_roast',
    labelVi: 'Hài hước, cà khịa nhẹ cùng kênh chat',
    targetCount: 1500,
    events: ['PLAYER_ATTACK_MISS', 'PLAYER_DODGE', 'ALLY_ARGUMENT'],
    priority: 5,
    cooldown: 3.4,
    emotions: ['sarcastic', 'teasing', 'excited', 'confident'],
    viOpeners: [
      'Thôi xong anh em nhìn pha vừa rồi đi,', 'Hỏi thật anh em pha đó có tính là đánh không?', 'Cười ra nước mắt với tình huống này luôn,',
      'Nói thật tôi không nhịn nổi cười nữa rồi,', 'Ủa đang đánh nhau hay đang tập thể dục vậy?', 'Pha xử lý đi vào lòng đất thật sự,',
      'Ai giải thích giùm tôi chuyện gì vừa xảy ra đi,', 'Có vẻ hôm nay trời hơi nhiều gió anh em ạ,', 'Không biết là cố tình hay lỡ tay nữa,',
      'Mạng ổn mà sao phản xạ hơi chậm thế nhỉ,'
    ],
    viCores: [
      'chém liền mấy nhát đầy khí thế mà không khí vẫn bình an vô sự',
      'động tác chuẩn bị thì cực kỳ hoành tráng nhưng kết quả lại hơi bất ngờ chút',
      'né kỹ đến mức tự chạy vòng quanh rồi quay lại đúng chỗ nguy hiểm nhất',
      'chắc định hù cho đối thủ giật mình trước chứ chưa có ý định gây sát thương đâu',
      'đôi khi những pha lỗi duyên dáng thế này lại là thứ khán giả nhớ lâu nhất',
      'tôi cũng từng gặp pha y hệt nên nhìn xong chỉ biết cười trừ đồng cảm thôi',
      'nhìn vẻ mặt nghiêm túc lao vào xong đánh trượt gọn gàng thật sự khó đỡ',
      'chắc tại bấm nhầm nút đúng giây quyết định chứ thực lực chắc không đến nỗi',
      'pha đó mà lọt vào video tổng hợp cuối tuần thì kiểu gì cũng đứng top luôn',
      'cũng may là pha sau sửa sai kịp không thì cả phòng chat trêu tới cuối trận'
    ],
    viClosers: [
      'cười xỉu thật sự!', 'duyên dáng quá đi!', 'ai từng bị vậy không?',
      'thôi bỏ qua làm lại!', 'giải trí cực mạnh!', 'không nhịn được cười!',
      'lần sau trúng nhé!', 'quá đáng yêu!'
    ],
    enLines: [
      ['Okay, be honest about that swing,', 'I cannot stop laughing at that,', 'Wait, was that part of the plan?', 'Definitely a bit windy out there,', 'We have all been there, right?'],
      ['all that dramatic buildup just to cleanly slice right through thin air', 'if style points counted for damage that would have been a knockout', 'sometimes the funniest bloopers end up being the most memorable clips', 'pretty sure that target wasn’t even moving and it still got away'],
      ['comedy gold!', 'tough look!', 'better luck next swing!', 'classic clip!', 'chat is laughing!']
    ],
    profanityHints: [0, 0, 0, 0, 0]
  },
  {
    id: 'free_banter',
    labelVi: 'Trò chuyện tự nhiên với người xem',
    targetCount: 1500,
    events: ['PLAYER_SEE_ENEMY', 'ALLY_CALL_HELP', 'ALLY_ARGUMENT', 'MASS_BATTLE_START'],
    priority: 5,
    cooldown: 3.8,
    emotions: ['confident', 'teasing', 'excited', 'sarcastic', 'anger', 'celebration'],
    viOpeners: [
      'Nói thật với anh em,', 'Chia sẻ nhanh chút nhé,', 'Không biết anh em có để ý không,', 'Thú thật là tôi thích nhịp trận kiểu này,',
      'Ngồi xem kỹ mới thấy một chi tiết hay,', 'Anh em thấy bản đồ hôm nay thế nào?', 'Tâm sự nhẹ một câu giữa trận nhé,',
      'Để ý góc nhìn camera đoạn này đi anh em,', 'Thỉnh thoảng có những trận cuốn từ đầu tới cuối,', 'Hỏi vui anh em đang xem chút,'
    ],
    viCores: [
      'chơi game kiểu này quan trọng nhất vẫn là cảm giác nhịp đánh sướng tay và công bằng',
      'mỗi lần thời tiết đổi sang sấm sét là nhìn bầu không khí chiến trường khác hẳn luôn',
      'nhiều người cứ thích lao nhanh nhưng thực ra đọc tình huống trước mới thắng dài lâu',
      'tôi luôn thích những trận có cả pha căng thẳng lẫn vài tình huống vui vẻ xen kẽ',
      'để ý cách đối phương đổi hướng di chuyển sẽ giúp đoán trước được khá nhiều đòn đánh',
      'cứ bình tĩnh giữ nhịp như thế này thì dù đối thủ đông hơn cũng không dễ áp đảo',
      'thực sự nể cách đội hình vẫn giữ được sự tập trung sau rất nhiều pha va chạm liên tục',
      'nếu là anh em thì sẽ ưu tiên nâng sát thương trước hay ưu tiên khả năng phòng thủ',
      'nhìn chi tiết ánh sáng và chuyển động nhân vật đoạn này phải nói là rất có lực',
      'giữa một trận đấu dài thì khoảnh khắc giao lưu ngắn thế này giúp mọi người thoải mái hơn'
    ],
    viClosers: [
      'anh em nghĩ sao?', 'cứ thoải mái chia sẻ nhé!', 'thế mới đáng xem!',
      'nhớ giữ nhịp nhé!', 'đoạn sau còn hay nữa!', 'cùng theo dõi tiếp nào!',
      'quá hợp lý luôn!', 'đúng ý tôi luôn!'
    ],
    enLines: [
      ['Real talk for a second,', 'Quick thought for you guys,', 'Not sure if you caught that,', 'Honestly, I love this pacing,', 'Funny detail right here,'],
      ['watching how smartly teams rotate makes the whole match feel alive', 'this storm lighting turns every single clash into a movie frame', 'staying calm beats rushing in blindly almost every single time', 'which style do you guys prefer — pure burst or steady control?'],
      ['curious what you think!', 'love this vibe!', 'stay tuned!', 'good stuff!', 'keep rolling!']
    ],
    profanityHints: [0, 0, 0, 0, 0]
  },
  {
    id: 'special_situation',
    labelVi: 'Khoảnh khắc cao trào đặc biệt',
    targetCount: 1000,
    events: ['BOSS_SPAWN', 'BOSS_RAGE', 'SIEGE_GATE_BREAK', 'MASS_BATTLE_CHAOS', 'VICTORY'],
    priority: 2,
    cooldown: 3.6,
    emotions: ['excited', 'panic', 'celebration', 'defiant', 'rage'],
    viOpeners: [
      'Dừng lại một giây nhìn cảnh này đi anh em,', 'Khoảnh khắc bước ngoặt của cả trận đây rồi,', 'Thề luôn đây là pha đáng nhớ nhất hôm nay,',
      'Tình huống này vượt ngoài mọi dự đoán luôn,', 'Không ai ngờ cục diện lại bẻ lái nhanh thế,', 'Chính thức bước vào giai đoạn cao trào nhất,',
      'Mọi ánh mắt đều đang đổ dồn về tâm điểm này,', 'Đúng kiểu cảnh quay triệu view luôn anh em,'
    ],
    viCores: [
      'cả hai con Boss khổng lồ cùng xuất hiện khiến chiến trường nóng lên gấp đôi',
      'một pha lật kèo đầy bất ngờ ngay khi hầu hết mọi người đều nghĩ đã an bài',
      'dưới cơn mưa sấm sét tất cả vẫn lao về phía trước không hề có dấu hiệu chậm lại',
      'chỉ trong đúng ba giây ngắn ngủi một quyết định táo bạo đã đổi luôn kết quả trận',
      'khi phòng tuyến chính sụp đổ thì toàn bộ trận đấu chuyển sang nhịp nhanh đến chóng mặt',
      'năng lượng va chạm ở trung tâm tạo ra khung cảnh ngoạn mục khó mà lặp lại lần hai',
      'từng thành viên còn lại vẫn chiến đấu hết mình tạo nên câu chuyện quá giàu cảm xúc',
      'khoảnh khắc này xứng đáng nằm đầu tiên trong mọi bản tổng kết nổi bật'
    ],
    viClosers: [
      'quá đáng nhớ!', 'nổi hết da gà!', 'không thể rời mắt!',
      'khoảnh khắc vàng!', 'đỉnh cao thực sự!', 'xem đi anh em ơi!',
      'lịch sử luôn rồi!', 'cực kỳ mãn nhãn!'
    ],
    enLines: [
      ['Pause and appreciate this moment,', 'Here is the turning point,', 'Nobody predicted this twist,', 'Peak drama right now,', 'Instant highlight moment,'],
      ['two massive bosses hitting the field at once just doubled the stakes', 'one fearless call in the final seconds flipped the entire scoreboard upside down', 'thunder rolling overhead while both armies collide full speed feels cinematic', 'this is the exact kind of wild climax people come back to watch again'],
      ['unforgettable!', 'pure cinema!', 'goosebumps!', 'what a moment!', 'iconic!']
    ],
    profanityHints: [0, 0, 1, 0, 1]
  },
];

const CONTEXT_TAGS_BY_CAT = {
  taunt_insult: ['duel', 'mindgame', 'hype', 'viewer_chat'],
  chase_flee: ['chase', 'escape', 'movement', 'tension'],
  mass_brawl: ['mass_battle', 'teamfight', 'chaos', 'frontline'],
  boss_fight: ['boss', 'raid', 'danger', 'timing'],
  ally_call: ['ally', 'teamwork', 'rescue', 'callout'],
  revenge_provoke: ['rematch', 'storyline', 'duel', 'payback'],
  hurt_pain: ['damage', 'reaction', 'low_hp', 'survival'],
  death_revive: ['death', 'revive', 'reset', 'comeback'],
  kill_steal: ['last_hit', 'credit', 'funny', 'teamplay'],
  skills_ultimate: ['skill', 'ultimate', 'combo', 'highlight'],
  fly_jump_dash: ['flight', 'jump', 'dash', 'dodge'],
  siege_war: ['siege', 'gate', 'objective', 'strategy'],
  victory_celebrate: ['victory', 'celebrate', 'outro', 'viewer_chat'],
  comedy_roast: ['comedy', 'blooper', 'banter', 'funny'],
  free_banter: ['banter', 'viewer_chat', 'commentary', 'social'],
  special_situation: ['event', 'special', 'climax', 'dramatic'],
};

// Natural, mature, viewer-interactive signature lines (NO childish insults, NO robotic spam)
const AUTHORED_SIGNATURES = {
  taunt_insult: [
    ['Nói thật với anh em, pha đối đầu này nhìn mà không chớp mắt được luôn!', 'vi', 'PLAYER_START_CHASE', 'defiant', 0],
    ['Anh em đoán xem kèo này ai đứng vững đến cuối?', 'vi', 'PLAYER_SEE_ENEMY', 'confident', 0],
    ['Tự tin bước lên thế này là tôi nể rồi đấy!', 'vi', 'PLAYER_SEE_ENEMY', 'sarcastic', 0],
    ['Thề luôn gặp đúng đối thủ cứng cựa rồi anh em ơi!', 'vi', 'PLAYER_ATTACK_START', 'excited', 0],
    ['Real talk, this duel is about to get heated!', 'en', 'PLAYER_SEE_ENEMY', 'confident', 0],
    ['Not gonna lie, I did not expect that bold opener!', 'en', 'PLAYER_ATTACK_START', 'excited', 0],
  ],
  chase_flee: [
    ['Ôi anh em ơi, pha thoát chết sát nút thật sự luôn!', 'vi', 'PLAYER_TARGET_ESCAPES', 'excited', 0],
    ['Nói thật tim tôi đập nhanh theo luôn đấy, chạy quá dẻo!', 'vi', 'PLAYER_START_CHASE', 'panic', 0],
    ['Còn tí máu thôi mà vẫn lách được qua cả vòng vây!', 'vi', 'PLAYER_LOW_HEALTH', 'excited', 0],
    ['Đừng chớp mắt nhé anh em, bám sát từng mét một kìa!', 'vi', 'PLAYER_START_CHASE', 'confident', 0],
    ['Hold your breath, that chase just got crazy close!', 'en', 'PLAYER_START_CHASE', 'panic', 0],
  ],
  boss_fight: [
    ['Nói thật với anh em, con Boss này vừa to vừa đánh rát thật sự!', 'vi', 'BOSS_SPAWN', 'excited', 0],
    ['Cẩn thận vùng đỏ anh em ơi, dính một phát là đi nửa cây đấy!', 'vi', 'BOSS_ATTACK', 'panic', 0],
    ['Pha né vừa rồi quá chuẩn luôn, đọc động tác quá nhạy!', 'vi', 'BOSS_ATTACK', 'confident', 0],
    ['Sắp hạ gục được rồi anh em ơi, đừng chủ quan giây cuối nhé!', 'vi', 'BOSS_LOW_HEALTH', 'excited', 0],
    ['Cuối cùng cũng hạ xong! Thú thật xem mà nín thở nãy giờ!', 'vi', 'BOSS_DEFEATED', 'celebration', 0],
    ['Wait till you see how hard this boss hits in phase two!', 'en', 'BOSS_RAGE', 'panic', 0],
  ],
  ally_call: [
    ['Nói thật có đồng đội quay lại cứu thế này xem ấm lòng hẳn!', 'vi', 'ALLY_RESCUE', 'confident', 0],
    ['Anh em thấy pha phối hợp chia góc vừa rồi có mượt không?', 'vi', 'ALLY_CALL_HELP', 'excited', 0],
    ['Bám sát đội hình nhé, đoạn này tách lẻ là dễ bị bắt lắm!', 'vi', 'ALLY_CALL_HELP', 'confident', 0],
    ['Đúng lúc cực kỳ luôn, thêm nửa giây nữa là không kịp rồi!', 'vi', 'ALLY_RESCUE', 'excited', 0],
  ],
  revenge_provoke: [
    ['Ồ gặp lại đúng đối thủ hồi nãy rồi anh em ơi, kèo trả lễ đây!', 'vi', 'PLAYER_SEE_ENEMY', 'defiant', 0],
    ['Thú thật tôi cứ chờ đúng khoảnh khắc tái đấu sòng phẳng này!', 'vi', 'PLAYER_SEE_ENEMY', 'confident', 0],
    ['Pha gỡ kèo quá ngọt, không còn gì để bàn luôn!', 'vi', 'PLAYER_KILL_ENEMY', 'excited', 0],
  ],
  kill_steal: [
    ['Ủa pha kết liễu đó nhanh quá anh em ạ, đúng chuẩn đồng đội thân!', 'vi', 'ALLY_STEAL_KILL', 'teasing', 0],
    ['Thôi miễn mục tiêu nằm xuống là cả đội có lợi rồi!', 'vi', 'ALLY_STEAL_KILL', 'sarcastic', 0],
    ['Xem mà vừa tiếc vừa bật cười, chậm đúng nửa giây!', 'vi', 'ALLY_STEAL_KILL', 'teasing', 0],
  ],
  comedy_roast: [
    ['Hỏi thật anh em, pha chém trượt đó có nên cắt làm clip vui không?', 'vi', 'PLAYER_ATTACK_MISS', 'teasing', 0],
    ['Chắc hôm nay gió hơi to nên đường kiếm lệch chút xíu thôi!', 'vi', 'PLAYER_ATTACK_MISS', 'sarcastic', 0],
    ['Thề luôn tôi không nhịn nổi cười với pha né vòng tròn vừa rồi!', 'vi', 'PLAYER_DODGE', 'teasing', 0],
  ],
  mass_brawl: [
    ['Anh em nhìn tâm giao tranh đi, đông đến mức không còn chỗ đứng!', 'vi', 'MASS_BATTLE_START', 'excited', 0],
    ['Nói thật xem combat tổng kiểu này mới đã cái mắt chứ!', 'vi', 'MASS_BATTLE_CHAOS', 'excited', 0],
    ['Không thể tin nổi vẫn giữ được đội hình giữa cơn bão kỹ năng này!', 'vi', 'MASS_BATTLE_CHAOS', 'confident', 0],
  ],
  siege_war: [
    ['Cổng thành sắp sập rồi anh em ơi, bước ngoặt ngay đây!', 'vi', 'SIEGE_GATE_BREAK', 'excited', 0],
    ['Cả đội hình đồng loạt tràn lên nhìn khí thế thật sự!', 'vi', 'ARMY_CHARGE', 'confident', 0],
  ],
  victory_celebrate: [
    ['Quá mãn nhãn anh em ơi! Cảm ơn cả nhà đã xem đến phút cuối!', 'vi', 'VICTORY', 'celebration', 0],
    ['Chiến thắng hoàn toàn xứng đáng sau một trận quá căng thẳng!', 'vi', 'VICTORY', 'celebration', 0],
    ['Anh em thích pha nào nhất trận này thì bình luận nhé!', 'vi', 'VICTORY', 'excited', 0],
  ],
  death_revive: [
    ['Tiếc thật, chỉ thiếu đúng một chút nữa thôi!', 'vi', 'DEFEAT', 'despair', 0],
    ['Quay trở lại rồi anh em ơi, lần này đánh tỉnh táo hơn nhiều!', 'vi', 'PLAYER_REVIVE', 'excited', 0],
  ],
  fly_jump_dash: [
    ['Pha lượn trên không né chiêu đó mượt thật sự anh em!', 'vi', 'PLAYER_FLY', 'excited', 0],
    ['Chớp mắt một cái đã lướt ra sau lưng đối thủ rồi!', 'vi', 'PLAYER_DASH', 'confident', 0],
  ],
};

function normalizeText(s) {
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

function estimateIntensity(text) {
  const lower = text.toLowerCase();
  if (/(nổi da gà|nghẹt thở|đứng tim|không thể tin nổi|quá điên rồ|ngàn cân treo sợi tóc|turning point|insane|unreal)/i.test(lower)) return 1;
  return 0;
}

function buildCategoryLines(spec, globalSeen, globalSeqRef) {
  const lines = [];
  const localSeen = new Set();

  const tryAdd = (text, language, event, emotion, explicitProf, voiceObj, extraTag) => {
    const clean = text.replace(/\s+/g, ' ').trim();
    const norm = normalizeText(clean);
    if (!clean || norm.length < 4) return false;
    if (localSeen.has(norm) || globalSeen.has(norm)) return false;
    localSeen.add(norm);
    globalSeen.add(norm);

    const idNum = globalSeqRef.value++;
    const voice = voiceObj || (idNum % 10 < 6 ? MALE_VOICES[idNum % MALE_VOICES.length] : FEMALE_VOICES[idNum % FEMALE_VOICES.length]);
    const prof = explicitProf !== undefined ? explicitProf : estimateIntensity(clean);
    const urgency = emotion === 'panic' || emotion === 'rage' ? 5 : emotion === 'anger' || emotion === 'excited' ? 4 : 3;
    const tags = [...CONTEXT_TAGS_BY_CAT[spec.id]];
    if (extraTag) tags.push(extraTag);
    if (language === 'en') tags.push('english');

    lines.push({
      id: `DLG_${spec.id.toUpperCase().slice(0, 6)}_${String(idNum).padStart(5, '0')}`,
      text: clean,
      language,
      voiceId: voice.voiceId,
      gender: voice.gender,
      personality: voice.personalityGroup,
      triggerEvent: event,
      category: spec.id,
      emotion,
      profanityLevel: prof,
      urgency,
      priority: spec.priority,
      cooldownSec: spec.cooldown,
      subtitle: clean,
      audioAsset: {
        provider: 'auto',
        voiceVi: voice.baseVoiceVi,
        voiceEn: voice.baseVoiceEn,
        geminiVoice: voice.geminiVoice,
        rate: voice.rate,
        pitchShiftCents: voice.pitchShiftCents,
      },
      contextTags: tags,
      variationGroup: `${spec.id}_${emotion}_${language}`,
    });
    return true;
  };

  // 1. Hand-authored signature lines first
  const authored = AUTHORED_SIGNATURES[spec.id] || [];
  for (const [text, lang, ev, em, prof] of authored) {
    tryAdd(text, lang, ev, em, prof, undefined, 'signature');
  }

  // Natural viewer-interactive mid-clauses & conversational tags
  const viMidTags = [
    '', ' ngay trước mắt cả hai phe', ' lúc nhịp trận đang lên cao nhất',
    ' không kịp chớp mắt luôn anh em', ' ngay tại điểm nóng giữa sân',
    ' trong tích tắc cực kỳ nhạy cảm', ' khi cả hai đều không muốn lùi bước',
    ' đúng kiểu trận đấu mà anh em thích xem', ' nghe mà muốn ngồi thẳng lưng dậy xem',
    ' khiến cả khu vực nóng rực lên', ' giữa lúc áp lực đang đè nặng từng giây',
    ' mà tôi nghĩ ít ai đoán trước được', ' ở khoảnh khắc quyết định này',
    ' ngay khi khán giả còn đang tranh luận', ' với độ chính xác cực kỳ cao',
    ' không chút do dự nào luôn', ' khi đội hình vẫn đang giằng co từng mét',
    ' làm đổi hẳn bầu không khí trận đấu', ' thật sự rất đáng xem lại lần nữa',
    ' giữa cơn mưa hiệu ứng dày đặc', ' đúng lúc tưởng chừng đã an bài',
    ' ai xem trực tiếp chắc đều thót tim'
  ];

  const enMidTags = [
    '', ' right in front of both squads', ' while the momentum is peaking',
    ' before anyone even had time to blink', ' with zero hesitation at all',
    ' right when everyone thought it was over', ' under nonstop pressure',
    ' in one of the wildest moments this match', ' straight through the thick of it'
  ];

  const viPersonaFlavors = [
    '', ' — anh em thấy tôi nói đúng không?', ' — thật sự quá cuốn!',
    ' — nhìn kỹ lại vẫn thấy hay!', ' — không đùa được đâu anh em!',
    ' — đúng là đáng từng giây!', ' — anh em bình luận cảm nghĩ nhé!',
    ' — tôi phải tua lại pha này mất!', ' — hồi hộp thật sự!',
    ' — quá tự nhiên luôn!'
  ];

  const targetEn = Math.floor(spec.targetCount * 0.2);
  let enAdded = lines.filter((l) => l.language === 'en').length;

  // 2. Build English diverse combinations (~20%)
  const [enOpen, enCore, enClose] = spec.enLines;
  let guard = 0;
  while (enAdded < targetEn && guard < targetEn * 30) {
    guard++;
    const o = pick(enOpen);
    const c = pick(enCore);
    const m = rand() < 0.62 ? pick(enMidTags) : '';
    const cl = rand() < 0.85 ? ` — ${pick(enClose)}` : '!';
    const full = `${o} ${c}${m}${cl}`;
    const ev = pick(spec.events);
    const em = pick(spec.emotions);
    if (tryAdd(full, 'en', ev, em)) enAdded++;
  }

  // 3. Build Vietnamese rich multi-clause combinations (~80%)
  guard = 0;
  const maxGuard = spec.targetCount * 40;
  while (lines.length < spec.targetCount && guard < maxGuard) {
    guard++;
    const o = pick(spec.viOpeners);
    const c = pick(spec.viCores);
    const m = rand() < 0.68 ? pick(viMidTags) : '';
    const cl = pick(spec.viClosers);
    const pf = rand() < 0.45 ? pick(viPersonaFlavors) : '';
    const style = guard % 4;
    let full = '';
    if (style === 0) full = `${o} ${c}${m}, ${cl}`;
    else if (style === 1) full = `${o} ${c}${m}! ${cl.charAt(0).toUpperCase()}${cl.slice(1)}${pf}`;
    else if (style === 2) full = `${c.charAt(0).toUpperCase()}${c.slice(1)}${m} — ${o.replace(/,$/, '')} ${cl}`;
    else full = `${o} ${c}${pf} ${cl}`;

    const ev = pick(spec.events);
    const em = pick(spec.emotions);
    tryAdd(full, 'vi', ev, em);
  }

  // 4. Deterministic top-up if random sampling hit collisions
  if (lines.length < spec.targetCount) {
    outer: for (let i = 0; i < spec.viOpeners.length; i++) {
      for (let j = 0; j < spec.viCores.length; j++) {
        for (let k = 0; k < viMidTags.length; k++) {
          for (let l = 0; l < spec.viClosers.length; l++) {
            const full = `${spec.viOpeners[i]} ${spec.viCores[j]}${viMidTags[k]} — ${spec.viClosers[l]}`;
            tryAdd(full, 'vi', spec.events[(i + j) % spec.events.length], spec.emotions[(k + l) % spec.emotions.length]);
            if (lines.length >= spec.targetCount) break outer;
          }
        }
      }
    }
  }

  return lines;
}

// ---------------------------------------------------------------------------
// 3. MULTI-TURN NATURAL CO-HOST CONVERSATIONS (320 A -> B -> C CHAINS)
// ---------------------------------------------------------------------------
function buildConversations() {
  const seedChains = [
    {
      group: 'chase_banter',
      triggerEvent: 'PLAYER_START_CHASE',
      minProfanity: 0,
      turns: [
        { role: 'A', gender: 'male', personality: 'nang_luong', text: 'Nói thật với anh em, pha rượt đuổi này bám sát quá!' },
        { role: 'B', gender: 'female', personality: 'nu_nang_dong', text: 'Chưa kịp thở đã đổi hướng ngay rồi, dẻo thật sự!' },
        { role: 'C', gender: 'male', personality: 'hai_huoc', text: 'Tôi cá là anh em xem cũng đang nín thở theo luôn!' },
      ],
    },
    {
      group: 'boss_chaos',
      triggerEvent: 'BOSS_RAGE',
      minProfanity: 0,
      turns: [
        { role: 'A', gender: 'male', personality: 'kich_tinh', text: 'Khoan đã, con Boss vừa đổi sang trạng thái cuồng nộ rồi!' },
        { role: 'B', gender: 'female', personality: 'nu_tu_tin', text: 'Giữ khoảng cách ra ngoài vùng đỏ trước rồi mới dồn sát thương!' },
        { role: 'C', gender: 'male', personality: 'day_dan', text: 'Đúng bài đấy, pha này không vội là ăn trọn đòn ngay!' },
      ],
    },
    {
      group: 'kill_steal_fight',
      triggerEvent: 'ALLY_STEAL_KILL',
      minProfanity: 0,
      turns: [
        { role: 'A', gender: 'male', personality: 'hai_huoc', text: 'Ủa đánh từ đầu tới cuối xong đồng đội gõ nhẹ cái ăn luôn kìa!' },
        { role: 'B', gender: 'female', personality: 'nu_ca_khia', text: 'Thôi chậm nửa giây thì chia vui đi, miễn cả đội có lợi thế!' },
        { role: 'C', gender: 'male', personality: 'dong_hanh', text: 'Đúng rồi, pha này phối hợp hạ gọn thế là đẹp lắm rồi!' },
      ],
    },
    {
      group: 'boss_spawn_shock',
      triggerEvent: 'BOSS_SPAWN',
      minProfanity: 0,
      turns: [
        { role: 'A', gender: 'male', personality: 'dien_anh', text: 'Anh em nhìn kìa, kích thước con Boss mới xuất hiện áp đảo quá!' },
        { role: 'B', gender: 'male', personality: 'day_dan', text: 'Phải tách hai cánh đánh kèm chứ đứng tụm một chỗ là nguy hiểm!' },
        { role: 'C', gender: 'female', personality: 'nu_bung_no', text: 'Để xem cả đội trụ vững qua đợt quét đầu tiên kiểu gì!' },
      ],
    },
    {
      group: 'ally_abandoned',
      triggerEvent: 'ALLY_ABANDONED',
      minProfanity: 0,
      turns: [
        { role: 'A', gender: 'male', personality: 'kich_tinh', text: 'Bị kẹp giữa vòng vây một mình thế này khó thở thật sự!' },
        { role: 'B', gender: 'male', personality: 'ca_khia', text: 'Ai bảo hồi nãy đẩy lên hơi sâu quá làm anh em chưa theo kịp!' },
        { role: 'A', gender: 'male', personality: 'dong_hanh', text: 'Thôi rút về tập hợp lại đi, pha sau cùng lao lên mới chắc!' },
      ],
    },
    {
      group: 'siege_push',
      triggerEvent: 'SIEGE_GATE_BREAK',
      minProfanity: 0,
      turns: [
        { role: 'A', gender: 'female', personality: 'nu_ca_tinh', text: 'Cánh cổng chính nứt toác rồi anh em ơi, đẩy mạnh lên!' },
        { role: 'B', gender: 'male', personality: 'mau_lua', text: 'Bên thủ đang dồn toàn bộ người ra chặn ngay trước cửa!' },
        { role: 'C', gender: 'male', personality: 'nhiet_huyet', text: 'Vượt qua điểm này là cục diện trận đấu đổi chiều hẳn luôn!' },
      ],
    },
    {
      group: 'roast_miss',
      triggerEvent: 'PLAYER_ATTACK_MISS',
      minProfanity: 0,
      turns: [
        { role: 'A', gender: 'female', personality: 'nu_ca_khia', text: 'Hỏi thật nhé, pha đó là định chém người hay chém gió đấy?' },
        { role: 'B', gender: 'male', personality: 'hai_huoc', text: 'Chắc hôm nay hơi nhiều gió nên đường kiếm lệch chút thôi!' },
        { role: 'C', gender: 'male', personality: 'nang_luong', text: 'Anh em xem chắc cũng bật cười, lần sau căn chuẩn hơn nha!' },
      ],
    },
    {
      group: 'aerial_dogfight',
      triggerEvent: 'PLAYER_FLY',
      minProfanity: 0,
      turns: [
        { role: 'A', gender: 'male', personality: 'nang_luong', text: 'Bay vút lên không trung né trọn chiêu dưới đất luôn!' },
        { role: 'B', gender: 'female', personality: 'nu_tinh_nghich', text: 'Tốc độ này mà bắt bằng mắt thường chắc hoa mắt mất!' },
        { role: 'A', gender: 'male', personality: 'tu_tin', text: 'Lao từ trên cao xuống góc này thì quá khó đỡ luôn!' },
      ],
    },
    {
      group: 'surrounded_rescue',
      triggerEvent: 'ALLY_RESCUE',
      minProfanity: 0,
      turns: [
        { role: 'A', gender: 'female', personality: 'nu_hai_huoc', text: 'Hú hồn, tưởng pha đó không thoát nổi khỏi vòng vây rồi!' },
        { role: 'B', gender: 'male', personality: 'day_dan', text: 'May mà đồng đội quay lại chắn đòn đúng nửa giây vàng!' },
        { role: 'A', gender: 'female', personality: 'nu_ca_tinh', text: 'Chơi với đồng đội ăn ý thế này xem đúng sướng thật sự!' },
      ],
    },
    {
      group: 'victory_flex',
      triggerEvent: 'VICTORY',
      minProfanity: 0,
      turns: [
        { role: 'A', gender: 'male', personality: 'mau_lua', text: 'Xong phim! Một chiến thắng không thể thuyết phục hơn anh em ơi!' },
        { role: 'B', gender: 'female', personality: 'nu_tu_tin', text: 'Cả đội giữ nhịp cực tốt từ đầu cho tới giây cuối cùng!' },
        { role: 'C', gender: 'male', personality: 'hai_huoc', text: 'Anh em thích khoảnh khắc nào nhất thì bình luận chia vui nhé!' },
      ],
    },
    {
      group: 'double_boss',
      triggerEvent: 'BOSS_SPAWN',
      minProfanity: 0,
      turns: [
        { role: 'A', gender: 'male', personality: 'kich_tinh', text: 'Ôi không, hai con Boss cùng xuất hiện một lúc luôn kìa!' },
        { role: 'B', gender: 'female', personality: 'nu_lanh_lung', text: 'Cần chia rõ người giữ từng hướng để tránh dính đòn chồng nhau.' },
        { role: 'C', gender: 'male', personality: 'nhiet_huyet', text: 'Đúng là thử thách cực đại, xem có qua nổi không anh em!' },
      ],
    },
    {
      group: 'revenge_clash',
      triggerEvent: 'PLAYER_SEE_ENEMY',
      minProfanity: 0,
      turns: [
        { role: 'A', gender: 'male', personality: 'nhiet_huyet', text: 'Gặp lại đúng đối thủ hồi nãy rồi anh em, kèo trả lễ bắt đầu!' },
        { role: 'B', gender: 'male', personality: 'ca_khia', text: 'Lần trước lỡ tay một nhịp, lần này chắc cẩn thận gấp đôi!' },
        { role: 'A', gender: 'male', personality: 'tu_tin', text: 'Thú thật xem mấy kèo duyên nợ thế này mới cuốn!' },
      ],
    },
  ];

  // Expand cleanly to 320 contextual multi-turn chains
  const chains = [];
  let seq = 1;
  for (const s of seedChains) {
    chains.push({ id: `CONV_${String(seq++).padStart(4, '0')}`, ...s });
  }
  const openersA = [
    'Nói thật với anh em, pha này căng hơn tôi tưởng nhiều!',
    'Anh em nhìn kỹ góc bên phải đi, biến lớn sắp tới!',
    'Thề luôn nhịp đánh vừa rồi làm tôi ngồi bật dậy xem!',
    'Con Boss quay lại khóa mục tiêu đúng hướng này rồi!',
    'Ủa anh em có để ý đội hình kia vừa đổi chiến thuật không?',
    'Giữ bình tĩnh thêm ba giây nữa là tuyệt kỹ hồi xong!',
    'Cánh phải đang chịu áp lực cực nặng, cần chia lửa ngay!',
    'Không biết anh em thấy sao chứ pha này rất đáng xem!',
    'Chỉ còn đúng một nhịp nữa là định đoạt được pha này!'
  ];
  const repliesB = [
    'Chuẩn rồi, chỉ cần bọc lót đúng nhịp là lật được kèo ngay!',
    'Coi chừng góc mù phía sau nhé, đừng đứng sát quá!',
    'Công nhận sát thương bên kia lớn thật, né trước là khôn ngoan!',
    'Bình tĩnh quan sát động tác rồi phản đòn sẽ hiệu quả hơn hẳn!',
    'Nếu giữ được tâm lý vững thế này thì cơ hội vẫn sáng lắm!',
    'Phối hợp chia hai hướng thế kia khiến đối thủ khó đoán bài!',
    'Đúng là mục tiêu vẫn quan trọng nhất, cứ tập trung mà đánh!',
    'Để xem pha xử lý tiếp theo có tạo được highlight không!'
  ];
  const closersC = [
    'Xem tận mắt mới thấy đã thật sự anh em ạ!',
    'Không được lơ là dù chỉ một giây lúc này đâu!',
    'Đúng là khoảnh khắc khiến cả phòng chat bùng nổ!',
    'Anh em nhớ để lại bình luận đoán xem ai thắng nhé!',
    'Pha này xứng đáng nằm đầu video tổng hợp hôm nay!',
    'Nhanh tay lùi ra khỏi vùng nguy hiểm kịp lúc quá hay!'
  ];
  const events = ['MASS_BATTLE_CHAOS', 'BOSS_RAGE', 'BOSS_ATTACK', 'PLAYER_START_CHASE', 'ALLY_CALL_HELP', 'ALLY_STEAL_KILL', 'SIEGE_GATE_BREAK', 'VICTORY'];

  for (let i = 0; i < openersA.length; i++) {
    for (let j = 0; j < repliesB.length; j++) {
      for (let k = 0; k < 4; k++) {
        if (chains.length >= 320) break;
        const cText = closersC[(i + j + k) % closersC.length];
        chains.push({
          id: `CONV_${String(seq++).padStart(4, '0')}`,
          group: `auto_chain_${i % 6}`,
          triggerEvent: events[(i + j + k) % events.length],
          minProfanity: 0,
          turns: [
            { role: 'A', gender: i % 2 === 0 ? 'male' : 'female', personality: i % 2 === 0 ? 'nang_luong' : 'nu_nang_dong', text: openersA[i] },
            { role: 'B', gender: j % 2 === 0 ? 'female' : 'male', personality: j % 2 === 0 ? 'nu_tu_tin' : 'day_dan', text: repliesB[j] },
            { role: 'C', gender: k % 2 === 0 ? 'male' : 'female', personality: k % 2 === 0 ? 'hai_huoc' : 'nu_ca_khia', text: cText },
          ],
        });
      }
    }
  }
  return chains;
}

// ---------------------------------------------------------------------------
// 4. EXECUTE GENERATION & WRITE PARTITIONED JSON
// ---------------------------------------------------------------------------
const globalSeen = new Set();
const globalSeqRef = { value: 1 };
const categoryStats = [];
const allEmotionCounts = {};
const allProfCounts = { 0: 0, 1: 0, 2: 0, 3: 0 };
let totalVi = 0;
let totalEn = 0;
let totalMale = 0;
let totalFemale = 0;
let totalLines = 0;

for (const spec of CATEGORY_SPECS) {
  const lines = buildCategoryLines(spec, globalSeen, globalSeqRef);
  const fileName = `${spec.id}.json`;
  const filePath = path.join(CAT_DIR, fileName);
  const payload = JSON.stringify(lines);
  fs.writeFileSync(filePath, payload, 'utf8');
  const sha256 = crypto.createHash('sha256').update(payload).digest('hex').slice(0, 16);

  let vi = 0, en = 0, male = 0, female = 0;
  for (const line of lines) {
    if (line.language === 'vi') vi++; else en++;
    if (line.gender === 'male') male++; else female++;
    allEmotionCounts[line.emotion] = (allEmotionCounts[line.emotion] || 0) + 1;
    allProfCounts[line.profanityLevel] = (allProfCounts[line.profanityLevel] || 0) + 1;
  }

  totalLines += lines.length;
  totalVi += vi;
  totalEn += en;
  totalMale += male;
  totalFemale += female;

  categoryStats.push({
    id: spec.id,
    labelVi: spec.labelVi,
    file: `/DIALOGUE/categories/${fileName}`,
    targetCount: spec.targetCount,
    actualCount: lines.length,
    viCount: vi,
    enCount: en,
    maleCount: male,
    femaleCount: female,
    sizeBytes: Buffer.byteLength(payload, 'utf8'),
    sha256,
    events: spec.events,
    priority: spec.priority,
  });
}

fs.writeFileSync(path.join(OUT_DIR, 'voice_profiles.json'), JSON.stringify(VOICE_PROFILES, null, 2), 'utf8');
const conversations = buildConversations();
fs.writeFileSync(path.join(OUT_DIR, 'conversations.json'), JSON.stringify(conversations, null, 2), 'utf8');

const manifest = {
  version: '3.0.0',
  generatedAt: new Date().toISOString(),
  totalLines,
  uniqueTexts: globalSeen.size,
  languages: { vi: totalVi, en: totalEn },
  genders: { male: totalMale, female: totalFemale },
  voiceProfilesCount: VOICE_PROFILES.length,
  maleVoicesCount: MALE_VOICES.length,
  femaleVoicesCount: FEMALE_VOICES.length,
  conversationChainsCount: conversations.length,
  emotionCounts: allEmotionCounts,
  profanityCounts: allProfCounts,
  categories: categoryStats,
};

fs.writeFileSync(path.join(OUT_DIR, 'dialogue_manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

console.log(`Generated ${totalLines} unique lines across ${categoryStats.length} categories, ${VOICE_PROFILES.length} voices (${MALE_VOICES.length}M/${FEMALE_VOICES.length}F), ${conversations.length} conversation chains.`);
console.log(`Languages: VI=${totalVi}, EN=${totalEn} | Intensity:`, allProfCounts);
