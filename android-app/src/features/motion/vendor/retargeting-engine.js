/**
 * retargeting-engine.js
 * ──────────────────────────────────────────────────────────────────
 * Engine thuần JS (không phụ thuộc DOM) để áp landmark MediaPipe
 * (body/hand, dạng JSON — xem POSE_JSON_SCHEMA.md) lên một avatar
 * .glb đã load bằng three.js.
 *
 * Trích xuất nguyên văn từ avatar_retargeting_harry_v8.html (bản demo
 * đã verify) — chỉ bỏ phần UI/DOM, LOGIC GIỮ NGUYÊN 100%.
 *
 * Cách dùng cơ bản (xem thêm README.md):
 *
 *   import * as THREE from "three";
 *   import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
 *   import { createAvatarRetargeter } from "./retargeting-engine.js";
 *
 *   const retargeter = createAvatarRetargeter(THREE);
 *
 *   const gltf = await new GLTFLoader().loadAsync("harry.glb");
 *   scene.add(gltf.scene);
 *   const { mappedCount, missingBones } = retargeter.loadAvatar(gltf.scene);
 *   if (missingBones.length) console.warn("Thiếu bone:", missingBones);
 *
 *   const poseData = await fetch("toi_pose.json").then(r => r.json());
 *   retargeter.setVideoDimensions(poseData.video_width, poseData.video_height);
 *
 *   // Mỗi frame (vd trong requestAnimationFrame hoặc timer theo poseData.fps):
 *   retargeter.applyFrame(poseData.frames[frameIndex]);
 *
 *   // Các tham số bàn giao đã được cố định trong engine.
 *   // Muốn đổi bộ thông số, sửa RETARGET_DEFAULTS bên dưới và build lại.
 * ──────────────────────────────────────────────────────────────────
 */

export function createAvatarRetargeter(THREE) {
  // ── Bone mapping mặc định — sửa nếu avatar khác dùng tên bone khác ──
const BONE_MAP = {
  // Harry / Mixamo-style rig: tên bone thực tế trong harry(1).glb
  NECK          : "Neck",
  HEAD          : "Head",
  RIGHT_SHOULDER : "RightShoulder",
  RIGHT_UPPER_ARM: "RightArm",
  RIGHT_FOREARM  : "RightForeArm",
  RIGHT_WRIST    : "RightHand",

  LEFT_SHOULDER  : "LeftShoulder",
  LEFT_UPPER_ARM : "LeftArm",
  LEFT_FOREARM   : "LeftForeArm",
  LEFT_WRIST     : "LeftHand",

  // Tay phải — mỗi ngón đủ 4 bones
  R_THUMB_1 : "RightHandThumb1",
  R_THUMB_2 : "RightHandThumb2",
  R_THUMB_3 : "RightHandThumb3",
  R_THUMB_4 : "RightHandThumb4",

  R_INDEX_1 : "RightHandIndex1",
  R_INDEX_2 : "RightHandIndex2",
  R_INDEX_3 : "RightHandIndex3",
  R_INDEX_4 : "RightHandIndex4",

  R_MIDDLE_1: "RightHandMiddle1",
  R_MIDDLE_2: "RightHandMiddle2",
  R_MIDDLE_3: "RightHandMiddle3",
  R_MIDDLE_4: "RightHandMiddle4",

  R_RING_1  : "RightHandRing1",
  R_RING_2  : "RightHandRing2",
  R_RING_3  : "RightHandRing3",
  R_RING_4  : "RightHandRing4",

  R_PINKY_1 : "RightHandPinky1",
  R_PINKY_2 : "RightHandPinky2",
  R_PINKY_3 : "RightHandPinky3",
  R_PINKY_4 : "RightHandPinky4",

  // Tay trái — mỗi ngón đủ 4 bones
  L_THUMB_1 : "LeftHandThumb1",
  L_THUMB_2 : "LeftHandThumb2",
  L_THUMB_3 : "LeftHandThumb3",
  L_THUMB_4 : "LeftHandThumb4",

  L_INDEX_1 : "LeftHandIndex1",
  L_INDEX_2 : "LeftHandIndex2",
  L_INDEX_3 : "LeftHandIndex3",
  L_INDEX_4 : "LeftHandIndex4",

  L_MIDDLE_1: "LeftHandMiddle1",
  L_MIDDLE_2: "LeftHandMiddle2",
  L_MIDDLE_3: "LeftHandMiddle3",
  L_MIDDLE_4: "LeftHandMiddle4",

  L_RING_1  : "LeftHandRing1",
  L_RING_2  : "LeftHandRing2",
  L_RING_3  : "LeftHandRing3",
  L_RING_4  : "LeftHandRing4",

  L_PINKY_1 : "LeftHandPinky1",
  L_PINKY_2 : "LeftHandPinky2",
  L_PINKY_3 : "LeftHandPinky3",
  L_PINKY_4 : "LeftHandPinky4",
};

const HAND_CHAINS_R = [
  [1,  2, "R_THUMB_1"], [2,  3, "R_THUMB_2"], [3,  4, "R_THUMB_3"], [3,  4, "R_THUMB_4"],
  [5,  6, "R_INDEX_1"], [6,  7, "R_INDEX_2"], [7,  8, "R_INDEX_3"], [7,  8, "R_INDEX_4"],
  [9, 10, "R_MIDDLE_1"],[10,11, "R_MIDDLE_2"],[11,12, "R_MIDDLE_3"],[11,12, "R_MIDDLE_4"],
  [13,14, "R_RING_1"],  [14,15, "R_RING_2"],  [15,16, "R_RING_3"],  [15,16, "R_RING_4"],
  [17,18, "R_PINKY_1"], [18,19, "R_PINKY_2"], [19,20, "R_PINKY_3"], [19,20, "R_PINKY_4"],
];

const HAND_CHAINS_L = [
  [1,  2, "L_THUMB_1"], [2,  3, "L_THUMB_2"], [3,  4, "L_THUMB_3"], [3,  4, "L_THUMB_4"],
  [5,  6, "L_INDEX_1"], [6,  7, "L_INDEX_2"], [7,  8, "L_INDEX_3"], [7,  8, "L_INDEX_4"],
  [9, 10, "L_MIDDLE_1"],[10,11, "L_MIDDLE_2"],[11,12, "L_MIDDLE_3"],[11,12, "L_MIDDLE_4"],
  [13,14, "L_RING_1"],  [14,15, "L_RING_2"],  [15,16, "L_RING_3"],  [15,16, "L_RING_4"],
  [17,18, "L_PINKY_1"], [18,19, "L_PINKY_2"], [19,20, "L_PINKY_3"], [19,20, "L_PINKY_4"],
];

  // ── Tham số bàn giao cố định cho avatar Harry ──
  // Muốn đổi các giá trị này, sửa tại đây rồi build/test lại package.
  // Object.freeze ngăn frontend vô tình ghi đè chúng ở runtime.
  const TUNING = Object.freeze({
    handForwardBias: 0.30,   // mét — đẩy tay về phía trước
    torsoClearance: 0.155,   // mét — khoảng hở an toàn khỏi thân
    fingerStrength: 1.0,     // bám sát landmark ngón tay tối đa
  });

  const DEBUG_RETARGET = { body: true, rightHand: true, leftHand: true };

  // ── State ──────────────────────────────────────────────────────
  let avatarModel = null;
  let boneMap = {};
  const restPoseData = {};
  const handRestBasis = {};
  let avatarCollision = null;
  let videoDims = { width: 1, height: 1 };


  /**
   * Gọi sau khi gltf.scene đã add vào scene three.js.
   * Tự scale avatar về chiều cao ~2 đơn vị, căn giữa, map bone theo
   * BONE_MAP, cache rest pose, và đo kích thước avatar để chống xuyên thân.
   * Trả về { mappedCount, totalMapped, missingBones } để log/validate.
   */
  function loadAvatar(gltfScene, opts = {}) {
    avatarModel = gltfScene;
    boneMap = {};

    if (opts.autoScale !== false) {
      const box = new THREE.Box3().setFromObject(avatarModel);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z);
      const scale = (opts.targetHeight ?? 2.0) / maxDim;
      avatarModel.scale.setScalar(scale);
      avatarModel.position.sub(center.multiplyScalar(scale));
      avatarModel.position.y += opts.yOffset ?? 0.05;
    }

    const registerBone = (b) => {
      if (!b || !b.name) return;
      boneMap[b.name] = b;
      boneMap[b.name.replace(/\./g, "")] = b;
    };
    avatarModel.traverse(obj => {
      if (obj.isSkinnedMesh && obj.skeleton) obj.skeleton.bones.forEach(registerBone);
    });
    avatarModel.traverse(obj => {
      if (obj.isBone || obj.type === "Bone") registerBone(obj);
    });

    let mappedCount = 0;
    const missingBones = [];
    Object.values(BONE_MAP).forEach(boneName => {
      if (getMappedBone(boneName)) mappedCount++;
      else missingBones.push(boneName);
    });

    avatarModel.updateMatrixWorld(true);
    cacheRestPose();
    updateAvatarCollisionGeometry();

    return { mappedCount, totalMapped: Object.keys(BONE_MAP).length, missingBones };
  }

  function setVideoDimensions(width, height) {
    videoDims = { width: width || 1, height: height || 1 };
  }

  function mpNormalizedToV3(pt) {
    const videoWidth = videoDims.width || 1;
    const videoHeight = videoDims.height || 1;
    const aspect = videoWidth / videoHeight;

    return new THREE.Vector3(
      (pt.x - 0.5) * aspect,
      -(pt.y - 0.5),
      -(pt.z || 0) * aspect,
    );
  }

  function getMappedBone(boneName) {
    if (!boneName) return null;
    return boneMap[boneName] || boneMap[boneName.replace(/\./g, "")] || null;
  }

      function getBoneWorldPosition(bone) {
    const p = new THREE.Vector3();
    bone.getWorldPosition(p);
    return p;
  }

  function getHierarchyWorldDirection(bone) {
    const p0 = getBoneWorldPosition(bone);
    const childBone = bone.children.find(c => c.isBone || c.type === "Bone");

    if (childBone) {
      const p1 = getBoneWorldPosition(childBone);
      const d = p1.sub(p0);
      if (d.lengthSq() > 1e-10) return d.normalize();
    }

    if (bone.parent && (bone.parent.isBone || bone.parent.type === "Bone")) {
      const pp = getBoneWorldPosition(bone.parent);
      const d = p0.sub(pp);
      if (d.lengthSq() > 1e-10) return d.normalize();
    }

    // Fallback hiếm gặp.
    const q = new THREE.Quaternion();
    bone.getWorldQuaternion(q);
    return new THREE.Vector3(0, 1, 0).applyQuaternion(q).normalize();
  }

  function makeBasisQuaternion(wrist, indexMcp, middleMcp, pinkyMcp, side = "R") {
    // Build a side-aware palm frame. The previous generic cross-product was
    // mirrored on the left hand, which could introduce an unnecessary 180°
    // roll before finger retargeting.
    let xAxis = side === "R"
      ? pinkyMcp.clone().sub(indexMcp)
      : indexMcp.clone().sub(pinkyMcp);
    let yAxis = middleMcp.clone().sub(wrist);

    if (xAxis.lengthSq() < 1e-10 || yAxis.lengthSq() < 1e-10) return null;

    xAxis.normalize();
    yAxis.normalize();
    xAxis.sub(yAxis.clone().multiplyScalar(xAxis.dot(yAxis)));
    if (xAxis.lengthSq() < 1e-10) return null;
    xAxis.normalize();

    const zAxis = xAxis.clone().cross(yAxis).normalize();
    yAxis = zAxis.clone().cross(xAxis).normalize();

    return new THREE.Quaternion()
      .setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis))
      .normalize();
  }

  function cacheHandRestBasis(side) {
    const prefix = side === "R" ? "RIGHT" : "LEFT";
    const hand = getMappedBone(BONE_MAP[`${prefix}_WRIST`]);
    const index1 = getMappedBone(BONE_MAP[`${side}_INDEX_1`]);
    const middle1 = getMappedBone(BONE_MAP[`${side}_MIDDLE_1`]);
    const pinky1 = getMappedBone(BONE_MAP[`${side}_PINKY_1`]);

    if (!hand || !index1 || !middle1 || !pinky1) return;

    const basisQuaternion = makeBasisQuaternion(
      getBoneWorldPosition(hand),
      getBoneWorldPosition(index1),
      getBoneWorldPosition(middle1),
      getBoneWorldPosition(pinky1),
      side,
    );
    if (!basisQuaternion) return;

    const handWorldQuaternion = new THREE.Quaternion();
    hand.getWorldQuaternion(handWorldQuaternion);

    const restPalmA = getBoneWorldPosition(index1).clone().sub(getBoneWorldPosition(hand));
    const restPalmB = getBoneWorldPosition(pinky1).clone().sub(getBoneWorldPosition(hand));
    const restPalmNormal = side === "R"
      ? restPalmA.clone().cross(restPalmB)
      : restPalmB.clone().cross(restPalmA);
    if (restPalmNormal.lengthSq() > 1e-10) restPalmNormal.normalize();

    // Trục ngang lòng bàn tay lúc rest (index1 -> pinky1) — dự phòng ổn
    // định cho makeSegmentFrameQuaternion, cùng công thức với
    // getHandPalmAcross() để phần delta rest→target tính đúng.
    const restPalmAcross = getBoneWorldPosition(pinky1).clone()
      .sub(getBoneWorldPosition(index1));
    if (restPalmAcross.lengthSq() > 1e-10) restPalmAcross.normalize();

    handRestBasis[side] = {
      basisQuaternion,
      handWorldQuaternion: handWorldQuaternion.clone(),
      palmNormalWorld: restPalmNormal.lengthSq() > 1e-10 ? restPalmNormal.clone() : null,
      palmAcrossWorld: restPalmAcross.lengthSq() > 1e-10 ? restPalmAcross.clone() : null,
    };
  }

  function cacheRestPose() {
    if (!avatarModel) return;

    Object.keys(restPoseData).forEach(name => delete restPoseData[name]);
    Object.keys(handRestBasis).forEach(name => delete handRestBasis[name]);

    avatarModel.updateMatrixWorld(true);

    // Chỉ cache mỗi bone thật một lần, không cache alias.
    const uniqueBones = [...new Set(
      Object.values(BONE_MAP)
        .map(getMappedBone)
        .filter(Boolean)
    )];

    uniqueBones.forEach(bone => {
      const restLocalQuaternion = bone.quaternion.clone();
      const restWorldQuaternion = new THREE.Quaternion();
      bone.getWorldQuaternion(restWorldQuaternion);

      restPoseData[bone.name] = {
        localQuaternion: restLocalQuaternion,
        worldQuaternion: restWorldQuaternion.clone(),
        worldDirection: getHierarchyWorldDirection(bone),
      };
    });

    cacheHandRestBasis("R");
    cacheHandRestBasis("L");

    console.log(
      "Rest pose cached:",
      Object.keys(restPoseData).length,
      "mapped bones | hand bases:",
      Object.keys(handRestBasis),
    );
  }

  function mpWorldToV3(pt) {
    return new THREE.Vector3(
      pt.x || 0,
      -(pt.y || 0),
      -(pt.z || 0),
    );
  }

  function landmarkToV3(pt, isWorld = false) {
    return isWorld ? mpWorldToV3(pt) : mpNormalizedToV3(pt);
  }

  function setBoneRotationFromWorldDir(bone, dirWorld, smooth = 0.45) {
    if (!bone || !dirWorld || dirWorld.lengthSq() < 1e-8) return;

    const rest = restPoseData[bone.name];
    if (!rest) return;

    const targetDirection = dirWorld.clone().normalize();

    const deltaWorldQuaternion = new THREE.Quaternion().setFromUnitVectors(
      rest.worldDirection.clone(),
      targetDirection,
    );

    const targetWorldQuaternion = deltaWorldQuaternion
      .multiply(rest.worldQuaternion.clone())
      .normalize();

    const parentWorldQuaternion = new THREE.Quaternion();
    if (bone.parent) bone.parent.getWorldQuaternion(parentWorldQuaternion);
    else parentWorldQuaternion.identity();

    const targetLocalQuaternion = parentWorldQuaternion
      .clone()
      .invert()
      .multiply(targetWorldQuaternion)
      .normalize();

    if (![targetLocalQuaternion.x, targetLocalQuaternion.y,
          targetLocalQuaternion.z, targetLocalQuaternion.w]
          .every(Number.isFinite)) {
      console.warn(`⚠️ Quaternion không hợp lệ tại "${bone.name}"`);
      return;
    }

    bone.quaternion.slerp(targetLocalQuaternion, smooth);
    bone.updateMatrixWorld(true);
  }

  function setHandOrientation(handLandmarks, side, isWorld = false, smooth = 0.5) {
    if (!handLandmarks || handLandmarks.length < 18) return;

    const prefix = side === "R" ? "RIGHT" : "LEFT";
    const handBone = getMappedBone(BONE_MAP[`${prefix}_WRIST`]);
    const rest = handRestBasis[side];
    if (!handBone || !rest) return;

    const p0  = landmarkToV3(handLandmarks[0],  isWorld);
    const p5  = landmarkToV3(handLandmarks[5],  isWorld);
    const p9  = landmarkToV3(handLandmarks[9],  isWorld);
    const p17 = landmarkToV3(handLandmarks[17], isWorld);

    const targetBasisQuaternion = makeBasisQuaternion(p0, p5, p9, p17, side);
    if (!targetBasisQuaternion) return;

    // Delta orientation của lòng bàn tay: targetBasis * inverse(restBasis)
    const delta = targetBasisQuaternion.clone()
      .multiply(rest.basisQuaternion.clone().invert())
      .normalize();

    const targetWorldQuaternion = delta
      .multiply(rest.handWorldQuaternion.clone())
      .normalize();

    const parentWorldQuaternion = new THREE.Quaternion();
    if (handBone.parent) handBone.parent.getWorldQuaternion(parentWorldQuaternion);
    else parentWorldQuaternion.identity();

    const targetLocalQuaternion = parentWorldQuaternion.clone()
      .invert()
      .multiply(targetWorldQuaternion)
      .normalize();

    if (![targetLocalQuaternion.x, targetLocalQuaternion.y,
          targetLocalQuaternion.z, targetLocalQuaternion.w]
          .every(Number.isFinite)) return;

    handBone.quaternion.slerp(targetLocalQuaternion, smooth);
    handBone.updateMatrixWorld(true);
  }

  function resetToRestPose() {
      Object.entries(restPoseData).forEach(([name, rest]) => {
        const bone = boneMap[name];
        if (!bone) return;

        bone.quaternion.copy(rest.localQuaternion);
      });

      avatarModel?.updateMatrixWorld(true);
  }

  function updateAvatarCollisionGeometry() {
    if (!avatarModel) return;
    avatarModel.updateMatrixWorld(true);

    const hips = boneMap["Hips"];
    const spine = boneMap["Spine2"] || boneMap["Spine1"] || boneMap["Spine"];
    const neck = boneMap["Neck"];
    const rShoulder = getMappedBone(BONE_MAP.RIGHT_SHOULDER);
    const lShoulder = getMappedBone(BONE_MAP.LEFT_SHOULDER);
    const rFore = getMappedBone(BONE_MAP.RIGHT_FOREARM);
    const lFore = getMappedBone(BONE_MAP.LEFT_FOREARM);
    const rHand = getMappedBone(BONE_MAP.RIGHT_WRIST);
    const lHand = getMappedBone(BONE_MAP.LEFT_WRIST);
    if (!hips || !spine || !neck || !rShoulder || !lShoulder || !rFore || !lFore || !rHand || !lHand) {
      avatarCollision = null;
      return;
    }

    const hp = getBoneWorldPosition(hips);
    const np = getBoneWorldPosition(neck);
    const rs = getBoneWorldPosition(rShoulder);
    const ls = getBoneWorldPosition(lShoulder);
    const shoulderWidth = rs.distanceTo(ls);
    const center = hp.clone().lerp(np, 0.55);

    avatarCollision = {
      center,
      bottomY: hp.y + shoulderWidth * 0.10,
      topY: np.y - shoulderWidth * 0.08,
      halfX: Math.max(shoulderWidth * 0.42, 0.06),
      halfZ: Math.max(shoulderWidth * 0.30, 0.05),
      shoulderWidth,
      forearmLen: {
        R: getBoneWorldPosition(rFore).distanceTo(getBoneWorldPosition(rHand)),
        L: getBoneWorldPosition(lFore).distanceTo(getBoneWorldPosition(lHand)),
      },
    };
  }

  function resolveAvatarTorsoPenetration(point, side) {
    if (!avatarCollision || !point) return point;
    const c = avatarCollision;
    const p = point.clone();
    const extra = Math.max(0, TUNING.torsoClearance);

    // Treat the torso as a rounded box. The extra clearance is applied
    // around the box rather than simply changing Z, so side-facing signs
    // are protected too.
    const minX = c.center.x - c.halfX - extra;
    const maxX = c.center.x + c.halfX + extra;
    const minY = c.bottomY - extra;
    const maxY = c.topY + extra;
    const minZ = c.center.z - c.halfZ - extra;
    const maxZ = c.center.z + c.halfZ + extra;

    if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY || p.z < minZ || p.z > maxZ) {
      return p;
    }

    // Push to the nearest surface. Prefer front/back because sign language
    // frequently places hands in front of the chest.
    const dFront = Math.abs(p.z - maxZ);
    const dBack  = Math.abs(p.z - minZ);
    const dLeft  = Math.abs(p.x - minX);
    const dRight = Math.abs(p.x - maxX);
    const dTop   = Math.abs(p.y - maxY);
    const dBottom= Math.abs(p.y - minY);
    const minD = Math.min(dFront, dBack, dLeft, dRight, dTop, dBottom);

    if (minD === dFront) p.z = maxZ;
    else if (minD === dBack) p.z = minZ;
    else if (minD === dLeft) p.x = minX;
    else if (minD === dRight) p.x = maxX;
    else if (minD === dTop) p.y = maxY;
    else p.y = minY;
    return p;
  }

  function applyArmPose(bodyLandmarks, isWorld = false) {
    if (!bodyLandmarks) return;
    if (!avatarCollision) updateAvatarCollisionGeometry();

    const MIN_VIS = 0.4;
    const lm = (idx) => {
      const p = bodyLandmarks[idx];
      return (p && (p.v === undefined || p.v > MIN_VIS)) ? p : null;
    };
    const p = (idx) => {
      const q = lm(idx);
      return q ? landmarkToV3(q, isWorld) : null;
    };

    const shoulderL = p(11), shoulderR = p(12);
    const elbowLRaw = p(13), elbowRRaw = p(14);
    const wristLRaw = p(15), wristRRaw = p(16);
    const hipL = p(23), hipR = p(24);
    const torsoPoints = [shoulderL, shoulderR, hipL, hipR].filter(Boolean);
    let torsoZ = 0;
    if (torsoPoints.length) torsoZ = torsoPoints.reduce((sum, v) => sum + v.z, 0) / torsoPoints.length;

    const forward = new THREE.Vector3(0, 0, 1);
    const elbowBias = TUNING.handForwardBias * 0.45;
    const elbowL = elbowLRaw ? elbowLRaw.clone().addScaledVector(forward, elbowBias) : null;
    const elbowR = elbowRRaw ? elbowRRaw.clone().addScaledVector(forward, elbowBias) : null;

    function correctedWristLandmark(raw) {
      if (!raw) return null;
      const w = raw.clone().addScaledVector(forward, TUNING.handForwardBias);
      w.z = Math.max(w.z, torsoZ + TUNING.torsoClearance * 0.75);
      return w;
    }

    const wristL = correctedWristLandmark(wristLRaw);
    const wristR = correctedWristLandmark(wristRRaw);

    function driveArm(side, shoulder, elbowTarget, wristTarget, forearmLen) {
      if (!shoulder || !elbowTarget) return null;
      const upperBone = getMappedBone(BONE_MAP[side === "R" ? "RIGHT_UPPER_ARM" : "LEFT_UPPER_ARM"]);
      const forearmBone = getMappedBone(BONE_MAP[side === "R" ? "RIGHT_FOREARM" : "LEFT_FOREARM"]);
      const wristBone = getMappedBone(BONE_MAP[side === "R" ? "RIGHT_WRIST" : "LEFT_WRIST"]);
      if (!upperBone || !forearmBone || !wristBone) return null;

      const upperDir = elbowTarget.clone().sub(shoulder).normalize();
      if (upperDir.lengthSq() < 1e-8) return null;
      setBoneRotationFromWorldDir(upperBone, upperDir, 0.78);
      avatarModel.updateMatrixWorld(true);

      const elbowAvatar = getBoneWorldPosition(forearmBone);
      let forearmDir = wristTarget
        ? wristTarget.clone().sub(elbowTarget).normalize()
        : elbowAvatar.clone().sub(getBoneWorldPosition(upperBone)).normalize();
      if (forearmDir.lengthSq() < 1e-8) return null;

      // Use the avatar's real forearm length and then perform the actual
      // collision test in avatar space. This is the important part that
      // removes the need for per-sign manual tuning.
      let predictedWrist = elbowAvatar.clone().add(forearmDir.clone().multiplyScalar(forearmLen));
      predictedWrist = resolveAvatarTorsoPenetration(predictedWrist, side);
      const finalDir = predictedWrist.clone().sub(elbowAvatar).normalize();
      if (finalDir.lengthSq() < 1e-8) return null;
      setBoneRotationFromWorldDir(forearmBone, finalDir, 0.84);

      return { elbowAvatar, upperBone, forearmBone, wristBone, forearmLen };
    }

    const resR = driveArm("R", shoulderR, elbowR, wristR, avatarCollision?.forearmLen.R || 0.25);
    const resL = driveArm("L", shoulderL, elbowL, wristL, avatarCollision?.forearmLen.L || 0.25);

    // ── Kéo 2 tay lại gần nhau khi video gốc cho thấy chúng gần/chạm
    // nhau (nắm tay, 2 ngón bắt chéo trước trán...). Vì mỗi tay hiện
    // đang được tính HOÀN TOÀN ĐỘC LẬP (không IK 2 tay chung), sai số
    // nhỏ của mỗi bên cộng dồn khác nhau khiến khoảng cách 2 cổ tay
    // trên avatar RA XA hơn nhiều so với video gốc. Bước này chỉ CHỈNH
    // LẠI khoảng cách cho đúng tỉ lệ thật — không phải IK 2 tay đầy đủ,
    // nên 2 bàn tay sẽ chạm/gần đúng vị trí, nhưng chưa chắc các NGÓN
    // lồng khít vào nhau (đan chéo ngón) như thật.
    coupleHandsIfClose(resR, resL, wristR, wristL, shoulderR, shoulderL);
  }

  function coupleHandsIfClose(resR, resL, wristRTarget, wristLTarget, shoulderRTarget, shoulderLTarget) {
    if (!resR || !resL || !wristRTarget || !wristLTarget || !shoulderRTarget || !shoulderLTarget) return;
    if (!avatarCollision) return;

    // Tỉ lệ quy đổi khoảng-cách-thật -> khoảng-cách-avatar, dựa trên bề
    // vai (đã biết đúng ở cả 2 không gian: landmark và avatar).
    const realShoulderSpan = shoulderRTarget.distanceTo(shoulderLTarget);
    if (realShoulderSpan < 1e-6) return;
    const scale = avatarCollision.shoulderWidth / realShoulderSpan;

    const desiredSpan = wristRTarget.distanceTo(wristLTarget) * scale;

    const wristRAvatar = getBoneWorldPosition(resR.wristBone);
    const wristLAvatar = getBoneWorldPosition(resL.wristBone);
    const actualSpan = wristRAvatar.distanceTo(wristLAvatar);

    // Chỉ can thiệp khi: (a) 2 tay THẬT SỰ gần nhau trong video (so với
    // bề vai) — để không ảnh hưởng các dấu 2 tay bình thường ở xa nhau —
    // và (b) avatar đang xa hơn đáng kể so với tỉ lệ đúng.
    const isIntendedClose = desiredSpan < avatarCollision.shoulderWidth * 0.9;
    if (!isIntendedClose || actualSpan <= desiredSpan * 1.05) return;

    const mid = wristRAvatar.clone().add(wristLAvatar).multiplyScalar(0.5);
    const pullEach = (actualSpan - desiredSpan) / 2;

    function pullWristToward(res, currentPos) {
      const dirToMid = mid.clone().sub(currentPos);
      if (dirToMid.lengthSq() < 1e-10) return;
      dirToMid.normalize();
      const newTarget = currentPos.clone().addScaledVector(dirToMid, pullEach);
      const forearmDir = newTarget.clone().sub(res.elbowAvatar).normalize();
      if (forearmDir.lengthSq() < 1e-8) return;
      setBoneRotationFromWorldDir(res.forearmBone, forearmDir, 1.0);
      avatarModel.updateMatrixWorld(true);
    }

    pullWristToward(resR, wristRAvatar);
    pullWristToward(resL, wristLAvatar);
  }

  function applyHeadPoseFromBody(bodyLandmarks, isWorld = false) {
    if (!bodyLandmarks) return;

    const nose = bodyLandmarks[0];
    const shoulderL = bodyLandmarks[11];
    const shoulderR = bodyLandmarks[12];
    if (!nose || !shoulderL || !shoulderR) return;

    const n = landmarkToV3(nose, isWorld);
    const sl = landmarkToV3(shoulderL, isWorld);
    const sr = landmarkToV3(shoulderR, isWorld);

    const shoulderMid = sl.clone().add(sr).multiplyScalar(0.5);
    const headDir = n.sub(shoulderMid);

    if (headDir.lengthSq() < 1e-8) return;
    headDir.normalize();

    const neckBone = getMappedBone(BONE_MAP.NECK);
    if (neckBone) {
      setBoneRotationFromWorldDir(neckBone, headDir, 0.45);
    }
  }

  function getHandPalmNormal(handLandmarks, isWorld = false, side = "R") {
    if (!handLandmarks || handLandmarks.length < 18) return null;
    const w  = landmarkToV3(handLandmarks[0], isWorld);
    const i5 = landmarkToV3(handLandmarks[5], isWorld);
    const p5 = landmarkToV3(handLandmarks[17], isWorld);
    const a = i5.clone().sub(w);
    const b = p5.clone().sub(w);
    // Keep the side's natural chirality. Do NOT blindly negate the left
    // normal: the rest pose is already mirrored and uses the same landmark
    // ordering, so negating it creates a left-hand twist.
    const normal = side === "R" ? a.cross(b) : b.cross(a);
    if (normal.lengthSq() < 1e-10) return null;
    return normal.normalize();
  }

  function getHandPalmAcross(handLandmarks, isWorld = false) {
    if (!handLandmarks || handLandmarks.length < 18) return null;
    const i5 = landmarkToV3(handLandmarks[5], isWorld);
    const p17 = landmarkToV3(handLandmarks[17], isWorld);
    const across = p17.clone().sub(i5);
    if (across.lengthSq() < 1e-10) return null;
    return across.normalize();
  }

  function makeSegmentFrameQuaternion(direction, palmNormal, palmAcross = null) {
    if (!direction || direction.lengthSq() < 1e-10) return null;
    const yAxis = direction.clone().normalize();

    function projectPerp(v) {
      const p = v.clone();
      p.addScaledVector(yAxis, -p.dot(yAxis));
      return p;
    }

    const primary = palmNormal ? projectPerp(palmNormal) : new THREE.Vector3();
    const primaryLen = primary.length();

    // Ngưỡng "đủ vuông góc để tin tưởng" — dưới ngưỡng này, palmNormal
    // gần song song với hướng đốt ngón (đúng tình huống ngón duỗi thẳng
    // ra trỏ) nên bắt đầu trộn dần sang trục dự phòng ổn định, thay vì
    // nhảy cứng sang 1 trục khác (gây giật/méo khi hướng ngón đi ngang
    // qua vùng ngưỡng).
    const BLEND_THRESHOLD = 0.35;
    let zAxis;

    if (primaryLen >= BLEND_THRESHOLD) {
      zAxis = primary.clone().normalize();
    } else {
      const fallbackSrc = palmAcross || new THREE.Vector3(0, 0, 1);
      const fallback = projectPerp(fallbackSrc);

      if (fallback.lengthSq() < 1e-8) {
        // Trục dự phòng cũng suy biến (cực hiếm) — thử thêm 1 trục nữa.
        const alt = Math.abs(yAxis.z) < 0.85
          ? new THREE.Vector3(0, 0, 1)
          : new THREE.Vector3(0, 1, 0);
        zAxis = projectPerp(alt);
        if (zAxis.lengthSq() < 1e-10) return null;
        zAxis.normalize();
      } else {
        fallback.normalize();
        if (primaryLen > 1e-6) {
          // Trộn mượt theo tỉ lệ primaryLen/BLEND_THRESHOLD (0 → hoàn
          // toàn dùng fallback, 1 → hoàn toàn dùng palmNormal).
          const t = primaryLen / BLEND_THRESHOLD;
          zAxis = primary.clone().normalize().lerp(fallback, 1 - t);
          if (zAxis.lengthSq() < 1e-10) zAxis = fallback.clone();
          zAxis.normalize();
        } else {
          zAxis = fallback;
        }
      }
    }

    const xAxis = yAxis.clone().cross(zAxis).normalize();
    zAxis = xAxis.clone().cross(yAxis).normalize();
    return new THREE.Quaternion()
      .setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis))
      .normalize();
  }

  function setFingerBoneFromRestFrame(
    bone,
    targetDir,
    targetPalmNormal,
    side,
    strength = 1.0,
    targetPalmAcross = null
  ) {
    if (!bone || !targetDir || targetDir.lengthSq() < 1e-10) return;
    const rest = restPoseData[bone.name];
    if (!rest || !rest.worldDirection) return;

    const desiredDir = targetDir.clone().normalize();
    const restDir = rest.worldDirection.clone().normalize();
    const handRest = handRestBasis[side];
    const restNormal = handRest?.palmNormalWorld;
    const restAcross = handRest?.palmAcrossWorld;

    let targetWorldQuaternion;
    const restFrame = makeSegmentFrameQuaternion(restDir, restNormal, restAcross);
    const targetFrame = makeSegmentFrameQuaternion(desiredDir, targetPalmNormal, targetPalmAcross);

    if (restFrame && targetFrame) {
      // Rotate the bone's rest world orientation by the difference between
      // target and rest segment frames. This retains the GLB-specific local
      // axis offset instead of assuming the bone's local +Y is its length axis.
      const frameDelta = targetFrame.clone()
        .multiply(restFrame.clone().invert())
        .normalize();
      targetWorldQuaternion = frameDelta
        .multiply(rest.worldQuaternion.clone())
        .normalize();
    } else {
      // Safe fallback for a degenerate palm frame.
      const swing = new THREE.Quaternion()
        .setFromUnitVectors(restDir, desiredDir)
        .normalize();
      targetWorldQuaternion = swing
        .multiply(rest.worldQuaternion.clone())
        .normalize();
    }

    const parentWorldQuaternion = new THREE.Quaternion();
    if (bone.parent) bone.parent.getWorldQuaternion(parentWorldQuaternion);
    else parentWorldQuaternion.identity();

    const targetLocalQuaternion = parentWorldQuaternion
      .invert()
      .multiply(targetWorldQuaternion)
      .normalize();

    if (![targetLocalQuaternion.x, targetLocalQuaternion.y,
          targetLocalQuaternion.z, targetLocalQuaternion.w]
          .every(Number.isFinite)) return;

    bone.quaternion.slerp(
      targetLocalQuaternion,
      THREE.MathUtils.clamp(strength, 0, 1)
    );
    bone.updateMatrixWorld(true);
  }

  function applyHandPose(handLandmarks, chains, side, isWorld = false) {
    if (!handLandmarks || handLandmarks.length < 21) return;

    const palmNormal = getHandPalmNormal(handLandmarks, isWorld, side);
    if (!palmNormal) return;
    const palmAcross = getHandPalmAcross(handLandmarks, isWorld);

    chains.forEach(([parentIdx, childIdx, boneKey]) => {
      const bone = getMappedBone(BONE_MAP[boneKey]);
      if (!bone) return;
      const ptA = handLandmarks[parentIdx];
      const ptB = handLandmarks[childIdx];
      if (!ptA || !ptB) return;

      const a = landmarkToV3(ptA, isWorld);
      const b = landmarkToV3(ptB, isWorld);
      const dir = b.sub(a);
      if (dir.lengthSq() < 1e-10) return;
      dir.normalize();

      setFingerBoneFromRestFrame(
        bone,
        dir,
        palmNormal,
        side,
        TUNING.fingerStrength,
        palmAcross
      );

      const euler = new THREE.Euler().setFromQuaternion(bone.quaternion);
      updateBoneListUI(
        boneKey,
        THREE.MathUtils.radToDeg(euler.x),
        THREE.MathUtils.radToDeg(euler.y),
        THREE.MathUtils.radToDeg(euler.z),
      );
    });
  }

  function applyFrame(fd) {
      if (!avatarModel || !fd) return;

      // IMPORTANT: always return to the actual GLB rest pose before a new
      // frame. This avoids accumulated rotation/drift across 54 frames.
      resetToRestPose();

      // World landmarks are preferred because they preserve 3D depth.
      const bodyLandmarks = fd.body_world || fd.body;
      const bodyIsWorld = !!fd.body_world;
      const rightHandLandmarks = fd.right_hand_world || fd.right_hand;
      const rightHandIsWorld = !!fd.right_hand_world;
      const leftHandLandmarks = fd.left_hand_world || fd.left_hand;
      const leftHandIsWorld = !!fd.left_hand_world;

      if (DEBUG_RETARGET.body && bodyLandmarks) {
        applyArmPose(bodyLandmarks, bodyIsWorld);
        // Restore the original head/neck movement from body landmarks.
        applyHeadPoseFromBody(bodyLandmarks, bodyIsWorld);
        avatarModel.updateMatrixWorld(true);
      }

      if (DEBUG_RETARGET.rightHand && rightHandLandmarks) {
        setHandOrientation(rightHandLandmarks, "R", rightHandIsWorld, 0.72);
        avatarModel.updateMatrixWorld(true);
        applyHandPose(rightHandLandmarks, HAND_CHAINS_R, "R", rightHandIsWorld);
        avatarModel.updateMatrixWorld(true);
      }

      if (DEBUG_RETARGET.leftHand && leftHandLandmarks) {
        setHandOrientation(leftHandLandmarks, "L", leftHandIsWorld, 0.72);
        avatarModel.updateMatrixWorld(true);
        applyHandPose(leftHandLandmarks, HAND_CHAINS_L, "L", leftHandIsWorld);
        avatarModel.updateMatrixWorld(true);
      }
  }

  return {
    // Thiết lập
    loadAvatar,
    setVideoDimensions,
    resetToRestPose,

    // Vòng lặp chính — gọi 1 lần mỗi frame pose data
    applyFrame,

    // Cấu hình runtime
    TUNING,
    BONE_MAP,
    DEBUG_RETARGET,

    // Dành cho debug/nâng cao (không bắt buộc dùng)
    get boneMap() { return boneMap; },
    get avatarCollision() { return avatarCollision; },
  };
}
