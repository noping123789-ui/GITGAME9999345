import * as THREE from 'three';
import { SpeechBubble } from '../types/game';
import { FighterRuntime } from './CombatSystem';

export type BanterTrigger =
  | 'start'
  | 'engage'
  | 'attack'
  | 'skill'
  | 'cast'
  | 'ultimate'
  | 'hit'
  | 'dodge'
  | 'knockback'
  | 'kill'
  | 'berserk'
  | 'victory';

const BANTER_POOLS: Record<BanterTrigger, string[]> = {
  start: [
    'Mở màn thôi anh em, vào nhịp luôn!',
    'Trận này hứa hẹn căng từ giây đầu đấy!',
    'Giữ đội hình chắc chắn, chuẩn bị va chạm!',
  ],
  engage: [
    'Đụng độ trực diện rồi, xem ai lì hơn!',
    'Áp sát nhanh thế, không cho kịp thở!',
    'Kèo này đúng nghĩa một chín một mười!',
    'Bắt đầu nóng lên rồi anh em ơi!',
    'Để xem bên nào giữ nhịp tốt hơn!',
    'Chạm mặt rồi, pha này không nhường nhau!',
  ],
  attack: [
    'Nhịp đánh sắc bén thật sự!',
    'Cú áp sát quá đúng thời điểm!',
    'Đẩy áp lực liên tục không nghỉ!',
  ],
  skill: [
    'Tung chiêu mở góc quá đẹp!',
    'Sát thương dồn vào cực kỳ chuẩn xác!',
    'Một pha nối combo quá mượt!',
  ],
  cast: [
    'Canh đúng giây sơ hở rồi!',
    'Pha ra đòn này nặng ký lắm đây!',
    'Xem cú này trúng bao nhiêu mục tiêu!',
    'Không để đối phương kịp lùi luôn!',
    'Góc đánh này khó né thật sự!',
    'Tung chiêu dứt khoát quá!',
  ],
  ultimate: [
    'BUNG CHIÊU CUỐI! Cả màn hình sáng rực!',
    'Pha định đoạt thế trận ngay lúc này!',
    'Quá cháy, sát thương nổ liên hoàn!',
  ],
  hit: [
    'Ui pha đó rát thật sự!',
    'Vẫn đứng vững được sau đòn nặng!',
    'Trúng hơi đau nhưng chưa ngã đâu!',
    'Lì đòn thật, lùi lại thở một nhịp!',
    'Chịu đòn xong là chuẩn bị trả kèo!',
  ],
  dodge: [
    'Lách sát nút luôn, phản xạ quá nhạy!',
    'Trượt trong gang tấc, mượt thật sự!',
    'Né nhẹ nhàng mà cực kỳ hiệu quả!',
  ],
  knockback: [
    'Bị hất văng ra xa rồi!',
    'Cú va chạm nặng tay quá!',
    'Khoảng cách bị mở toang luôn!',
  ],
  kill: [
    'Hạ gục gọn gàng! Quá bản lĩnh!',
    'Xử lý sạch sẽ, không tốn nhịp thừa!',
    'Pha dứt điểm lạnh lùng thật sự!',
    'Chốt hạ chuẩn xác từng mili giây!',
    'Ăn kèo thuyết phục hoàn toàn!',
  ],
  berserk: [
    'BẬT NỘ RỒI! Nhịp trận tăng tốc cực gắt!',
    'Đẩy sát thương tối đa, không lùi bước!',
    'Khoảnh khắc bùng nổ nhất trận đấu!',
  ],
  victory: [
    'Chiến thắng xứng đáng cho cả đội!',
    'Một trận đấu quá mãn nhãn từ đầu tới cuối!',
  ],
};

interface ActiveBanter {
  id: number;
  fighterId: string;
  speaker: string;
  team: 'teamA' | 'teamB';
  text: string;
  worldPos: THREE.Vector3;
  life: number;
  createdAt: number;
}

export class BanterSystem {
  private readonly active: ActiveBanter[] = [];
  private readonly lastSpokeAt = new Map<string, number>();
  private seq = 1;
  private readonly _proj = new THREE.Vector3();

  public trySpeak(fighter: FighterRuntime, trigger: BanterTrigger, elapsed: number, force = false): string | null {
    if (fighter.dead) return null;
    const prev = this.lastSpokeAt.get(fighter.id) ?? -99;
    const cooldown = force ? 1.2 : 3.4;
    if (elapsed - prev < cooldown) return null;
    if (!force && this.active.length >= 6) return null;

    const pool = BANTER_POOLS[trigger];
    const text = pool[Math.floor(Math.random() * pool.length)];

    // Replace existing bubble for same fighter so text never overlaps itself
    const existingIdx = this.active.findIndex((b) => b.fighterId === fighter.id);
    if (existingIdx >= 0) {
      this.active.splice(existingIdx, 1);
    }

    this.lastSpokeAt.set(fighter.id, elapsed);
    this.active.push({
      id: this.seq++,
      fighterId: fighter.id,
      speaker: fighter.charDef.name,
      team: fighter.team,
      text,
      worldPos: fighter.pos,
      life: 2.5,
      createdAt: performance.now(),
    });
    return text;
  }

  public updateAndProject(
    dt: number,
    camera: THREE.PerspectiveCamera,
    viewportW: number,
    viewportH: number,
    isMultistream: boolean,
  ): SpeechBubble[] {
    for (let i = this.active.length - 1; i >= 0; i--) {
      this.active[i].life -= dt;
      if (this.active[i].life <= 0) {
        this.active.splice(i, 1);
      }
    }

    if (isMultistream) return [];

    const out: SpeechBubble[] = [];
    for (let i = 0; i < this.active.length; i++) {
      const b = this.active[i];
      this._proj.set(b.worldPos.x, b.worldPos.y + 2.65, b.worldPos.z).project(camera);
      if (this._proj.z < -1 || this._proj.z > 1) continue;
      const sx = (this._proj.x + 1) * 0.5 * viewportW;
      const sy = (-this._proj.y + 1) * 0.5 * viewportH;
      if (sx < -80 || sx > viewportW + 80 || sy < -40 || sy > viewportH + 40) continue;
      out.push({
        id: b.id,
        fighterId: b.fighterId,
        speaker: b.speaker,
        team: b.team,
        text: b.text,
        x: sx,
        y: sy,
        createdAt: b.createdAt,
      });
    }
    return out;
  }

  public clear() {
    this.active.length = 0;
    this.lastSpokeAt.clear();
  }
}
