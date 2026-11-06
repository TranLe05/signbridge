/**
 * sentence-sequencer.js
 * ──────────────────────────────────────────────────────────────────
 * Ghép nhiều file pose JSON (mỗi file = 1 sign đơn, đã ĐÚNG THỨ TỰ
 * ngữ pháp VSL — vd ["toi_pose.json", "truong_pose.json", "di_pose.json"]
 * cho câu nguồn "tôi đi tới trường" → VSL "tôi trường đi") thành MỘT
 * chuỗi animation liên tục.
 *
 * Không phụ thuộc three.js — chạy được cả trên browser lẫn Node (backend
 * có thể dùng để "nướng sẵn" (pre-bake) file câu hoàn chỉnh).
 *
 * KHÔNG xử lý việc chuyển câu thường → thứ tự gloss VSL — việc đó do nơi
 * khác làm (NLP / quy tắc riêng của bạn); module này chỉ nhận ĐẦU VÀO là
 * danh sách sign đã đúng thứ tự.
 *
 * Output có CÙNG SCHEMA với 1 file pose JSON đơn (xem POSE_JSON_SCHEMA.md)
 * — nên mọi code phát frame đang có cho 1 từ (vd demo.html) DÙNG ĐƯỢC
 * NGUYÊN XI cho cả câu, không cần viết player mới.
 *
 * Cách dùng cơ bản:
 *
 *   import { buildSentenceFrames } from "./sentence-sequencer.js";
 *
 *   const toi    = await fetch("toi_pose.json").then(r => r.json());
 *   const truong = await fetch("truong_pose.json").then(r => r.json());
 *   const di     = await fetch("di_pose.json").then(r => r.json());
 *
 *   const sentence = buildSentenceFrames([toi, truong, di]);
 *   // sentence.{word, fps, video_width, video_height, n_frames, frames}
 *   // → đưa thẳng vào retargeter.applyFrame(sentence.frames[i]) như 1 từ đơn.
 * ──────────────────────────────────────────────────────────────────
 */

/** Easing mượt hơn tuyến tính thuần (chậm-nhanh-chậm), tránh chuyển động "máy móc". */
function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function lerpNum(a, b, t) {
  return a + (b - a) * t;
}

/** Nội suy 1 mảng landmark (33 điểm body hoặc 21 điểm tay). Null-safe. */
function lerpLandmarkArray(a, b, t) {
  if (!a && !b) return null;
  if (!a || !b) return t < 0.5 ? (a || null) : (b || null); // thiếu 1 bên: giữ bên gần hơn, không bịa dữ liệu
  if (a.length !== b.length) return t < 0.5 ? a : b; // schema lệch (hiếm) — không nội suy bừa

  const out = new Array(a.length);
  for (let i = 0; i < a.length; i++) {
    const pa = a[i], pb = b[i];
    if (!pa || !pb) { out[i] = t < 0.5 ? (pa || null) : (pb || null); continue; }
    const point = {
      x: lerpNum(pa.x, pb.x, t),
      y: lerpNum(pa.y, pb.y, t),
      z: lerpNum(pa.z, pb.z, t),
    };
    if (pa.v !== undefined || pb.v !== undefined) {
      point.v = lerpNum(pa.v ?? pb.v, pb.v ?? pa.v, t);
    }
    out[i] = point;
  }
  return out;
}

/**
 * Nội suy ma trận 4x4 (head_matrix) dạng flat 16 số, bằng cách nội suy
 * TRỰC TIẾP từng phần tử. Đây là xấp xỉ (không chuẩn hoá lại thành true
 * rotation matrix), nhưng vì chỉ dùng cho đoạn CHUYỂN TIẾP NGẮN (~0.1-0.3s)
 * nên sai lệch không đáng kể trên avatar. Nếu cần chính xác tuyệt đối,
 * decompose ra quaternion rồi slerp ở tầng gọi (cần three.js).
 */
function lerpHeadMatrix(a, b, t) {
  if (!a && !b) return null;
  if (!a || !b || a.length !== 16 || b.length !== 16) return t < 0.5 ? (a || null) : (b || null);
  const out = new Array(16);
  for (let i = 0; i < 16; i++) out[i] = lerpNum(a[i], b[i], t);
  return out;
}

function lerpFrame(frameA, frameB, t, tOverride) {
  const eased = smoothstep(Math.max(0, Math.min(1, t)));
  return {
    t: tOverride,
    body: lerpLandmarkArray(frameA.body, frameB.body, eased),
    body_world: lerpLandmarkArray(frameA.body_world, frameB.body_world, eased),
    right_hand: lerpLandmarkArray(frameA.right_hand, frameB.right_hand, eased),
    right_hand_world: lerpLandmarkArray(frameA.right_hand_world, frameB.right_hand_world, eased),
    left_hand: lerpLandmarkArray(frameA.left_hand, frameB.left_hand, eased),
    left_hand_world: lerpLandmarkArray(frameA.left_hand_world, frameB.left_hand_world, eased),
    head_matrix: lerpHeadMatrix(frameA.head_matrix, frameB.head_matrix, eased),
  };
}

/** Lấy lại đúng fps gốc nếu 1 sign quay ở tốc độ khác hẳn targetFps. */
function resampleFramesToFps(frames, srcFps, dstFps) {
  if (!frames.length) return [];
  if (!srcFps || Math.abs(srcFps - dstFps) < 0.5) return frames; // đủ gần, khỏi resample

  const duration = (frames.length - 1) / srcFps;
  const dstCount = Math.max(1, Math.round(duration * dstFps) + 1);
  const out = [];
  for (let i = 0; i < dstCount; i++) {
    const srcIdxFloat = (i / dstFps) * srcFps;
    const i0 = Math.min(frames.length - 1, Math.floor(srcIdxFloat));
    const i1 = Math.min(frames.length - 1, i0 + 1);
    const frac = srcIdxFloat - i0;
    out.push(lerpFrame(frames[i0], frames[i1], frac, 0));
  }
  return out;
}

/**
 * Phát hiện & cắt đoạn "tay nghỉ" ở đầu/cuối 1 sign — xem giải thích đầy
 * đủ trong README.md (mục "Tự cắt đoạn tay nghỉ"). Tóm tắt: video nguồn
 * thường quay cả đoạn người múa bỏ tay xuống nghỉ trước khi dừng quay;
 * đoạn đó lẫn vào JSON trích xuất. Thay vì bắt người dùng tự cắt video,
 * hàm này tự nhận diện bằng cách so cổ tay với hông: cổ tay ở ngang/dưới
 * hông và không di chuyển gì đặc biệt → coi là đang nghỉ (signing space
 * thật sự luôn ở ngang hông trở lên).
 */
function wristAboveHipGap(frame, side) {
  const body = frame.body_world || frame.body;
  if (!body) return null;
  const wrist = body[side === "R" ? 16 : 15];
  const hip = body[side === "R" ? 24 : 23];
  if (!wrist || !hip) return null;
  return hip.y - wrist.y; // dương & càng lớn = cổ tay càng cao hơn hông
}

function isFrameActive(frame, threshold) {
  return ["R", "L"].some(side => {
    const gap = wristAboveHipGap(frame, side);
    return gap !== null && gap > threshold;
  });
}

/**
 * Cắt bỏ đoạn "tay nghỉ" dư ở đầu/cuối mảng frame của 1 sign.
 *
 * @param {object[]} frames - mảng frame của 1 sign (sign.frames).
 * @param {object} [options]
 * @param {number} [options.restThresholdWorld=0.06] - ngưỡng (mét) cổ tay
 *        phải cao hơn hông bao nhiêu mới tính là "đang hoạt động", khi
 *        frame có body_world.
 * @param {number} [options.restThresholdNorm=0.04] - ngưỡng tương tự khi
 *        frame chỉ có body (toạ độ normalized [0,1]).
 * @param {number} [options.restPaddingFrames=2] - giữ thêm vài frame đệm
 *        quanh điểm cắt để chuyển động không bị cắt cụt đột ngột.
 * @param {boolean} [options.trimLeadingRest=true]
 * @param {boolean} [options.trimTrailingRest=true]
 * @param {number} [options.maxTrimRatio=0.7] - nếu thuật toán tính ra phải
 *        cắt nhiều hơn tỉ lệ này so với tổng số frame, coi là báo nhầm
 *        (sign có tay ở thấp xuyên suốt) và GIỮ NGUYÊN, không cắt — an
 *        toàn hơn là cắt nhầm mất 1 phần sign thật.
 */
export function trimRestFrames(frames, options = {}) {
  if (!frames || frames.length < 4) return frames;

  const isWorld = !!frames[0].body_world;
  const threshold = isWorld
    ? (options.restThresholdWorld ?? 0.06)
    : (options.restThresholdNorm ?? 0.04);
  const padding = options.restPaddingFrames ?? 2;
  const maxTrimRatio = options.maxTrimRatio ?? 0.7;

  let start = 0, end = frames.length - 1;

  if (options.trimTrailingRest !== false) {
    let i = frames.length - 1;
    while (i > 0 && !isFrameActive(frames[i], threshold)) i--;
    end = Math.min(frames.length - 1, i + padding);
  }
  if (options.trimLeadingRest !== false) {
    let i = 0;
    while (i < frames.length - 1 && !isFrameActive(frames[i], threshold)) i++;
    start = Math.max(0, i - padding);
  }

  if (start >= end) return frames; // toàn bộ bị coi "nghỉ" — khả năng cao báo nhầm, giữ nguyên cho an toàn
  const trimmedCount = frames.length - (end - start + 1);
  if (trimmedCount / frames.length > maxTrimRatio) return frames;

  return frames.slice(start, end + 1);
}

/**
 * Quy đổi landmark normalized của từng video về aspect ratio chung của câu.
 * Engine dùng video_width/video_height toàn cục để đổi normalized x/z sang
 * không gian 3D; nếu các video có aspect ratio khác nhau mà không quy đổi,
 * các sign sau sign đầu có thể bị lệch tỉ lệ khi thiếu *_world.
 * body_world và *_hand_world là tọa độ mét nên không bị thay đổi.
 */
function normalizeFrameAspect(frames, sourceWidth, sourceHeight, targetWidth, targetHeight) {
  const values = [sourceWidth, sourceHeight, targetWidth, targetHeight].map(Number);
  if (!values.every(v => Number.isFinite(v) && v > 0)) return frames;
  const sourceAspect = values[0] / values[1];
  const targetAspect = values[2] / values[3];
  const ratio = sourceAspect / targetAspect;
  if (!Number.isFinite(ratio) || Math.abs(ratio - 1) < 1e-6) return frames;

  const normalizedKeys = ['body', 'right_hand', 'left_hand'];
  return frames.map(frame => {
    const copy = { ...frame };
    for (const key of normalizedKeys) {
      if (!Array.isArray(frame[key])) continue;
      copy[key] = frame[key].map(point => {
        if (!point) return point;
        const next = { ...point };
        if (Number.isFinite(next.x)) next.x = 0.5 + (next.x - 0.5) * ratio;
        if (Number.isFinite(next.z)) next.z *= ratio;
        return next;
      });
    }
    return copy;
  });
}

/**
 * Ghép danh sách sign (đã parse JSON, đúng thứ tự VSL) thành 1 chuỗi
 * frame liên tục, có chèn vài frame chuyển tiếp (nội suy) giữa các sign
 * để tránh giật/nhảy khi đổi từ sign này sang sign kế tiếp. Mặc định tự
 * cắt đoạn "tay nghỉ" đầu/cuối mỗi sign trước khi ghép (xem trimRestFrames).
 *
 * @param {object[]} signs - mảng pose-JSON đã parse, >= 1 phần tử.
 * @param {object} [options]
 * @param {number} [options.transitionMs=220] - thời lượng chuyển tiếp giữa 2 sign (ms).
 * @param {number} [options.targetFps] - fps chung cho cả câu (mặc định = fps của sign đầu tiên).
 * @param {boolean} [options.trimRest=true] - tắt hẳn việc tự cắt "tay nghỉ" nếu cần (vd đã tự cắt video từ trước).
 *        Các option riêng của trimRestFrames (restThresholdWorld, trimLeadingRest...) cũng truyền qua được ở đây.
 * @returns {object} cùng schema 1 file pose JSON đơn — {word, fps, video_width,
 *          video_height, n_frames, frames}.
 */
export function buildSentenceFrames(signs, options = {}) {
  if (!Array.isArray(signs) || signs.length === 0) {
    throw new Error("buildSentenceFrames: cần ít nhất 1 sign.");
  }

  // Bỏ qua sign không có frames để tránh tạo câu có nhãn nhưng không có animation.
  const validSigns = signs.filter(sign => Array.isArray(sign?.frames) && sign.frames.length > 0);
  if (validSigns.length === 0) {
    throw new Error("buildSentenceFrames: không có sign nào chứa frames hợp lệ.");
  }

  const targetFps = Number(options.targetFps) > 0 ? Number(options.targetFps) : (Number(validSigns[0].fps) > 0 ? Number(validSigns[0].fps) : 30);
  const targetWidth = Number(validSigns[0].video_width) || 1;
  const targetHeight = Number(validSigns[0].video_height) || 1;
  const transitionFrameCount = Math.max(0, Math.round(((options.transitionMs ?? 220) / 1000) * targetFps));
  const holdFrameCount = Math.max(0, Math.round(((options.holdMs ?? 0) / 1000) * targetFps));

  const outFrames = [];
  let tCursor = 0;

  const pushFrame = (frameData) => {
    outFrames.push({ ...frameData, t: Number(tCursor.toFixed(4)) });
    tCursor += 1 / targetFps;
  };

  for (let s = 0; s < validSigns.length; s++) {
    const sign = validSigns[s];

    const trimmed = options.trimRest === false ? sign.frames : trimRestFrames(sign.frames, options);
    const aspectAdjusted = normalizeFrameAspect(
      trimmed,
      sign.video_width, sign.video_height,
      targetWidth, targetHeight,
    );
    const resampled = resampleFramesToFps(aspectAdjusted, sign.fps, targetFps);

    // ── Chuyển tiếp từ cuối sign TRƯỚC sang đầu sign NÀY ──
    if (outFrames.length > 0) {
      const fromFrame = outFrames[outFrames.length - 1];
      const toFrame = resampled[0];
      for (let i = 1; i <= transitionFrameCount; i++) {
        const t = i / (transitionFrameCount + 1);
        pushFrame(lerpFrame(fromFrame, toFrame, t));
      }
    }

    // ── Frame của chính sign này ──
    resampled.forEach(f => pushFrame(f));

    // ── Giữ nguyên frame cuối thêm 1 nhịp (nếu có yêu cầu) ──
    const lastFrame = resampled[resampled.length - 1];
    for (let i = 0; i < holdFrameCount; i++) pushFrame(lastFrame);
  }

  return {
    word: validSigns.map(s => s.word || "?").join(" "),
    fps: targetFps,
    video_width: validSigns[0].video_width,
    video_height: validSigns[0].video_height,
    n_frames: outFrames.length,
    frames: outFrames,
  };
}

/**
 * Tiện ích cho browser: tự fetch từng file JSON theo URL rồi ghép câu.
 * Backend/Node nên tự đọc file + JSON.parse rồi gọi buildSentenceFrames
 * trực tiếp (không cần hàm này).
 */
export async function loadAndBuildSentence(urls, options = {}) {
  const signs = await Promise.all(urls.map(u => fetch(u).then(r => r.json())));
  return buildSentenceFrames(signs, options);
}
