const PRIVILEGED_POSITION_IDS = new Set(["DFTC-POS-0001", "DFTC-POS-0003"]);
const PRIVILEGED_POSITIONS = new Set(["acting section head", "division chief"]);

function normalizedPositionIds(obj) {
  const staff = obj?.staff_profile || obj?.staffProfile || {};
  return [obj?.position_id, staff.position_id]
    .map((id) => String(id ?? "").trim().toUpperCase())
    .filter(Boolean);
}

function normalizedPositions(user) {
  const staff = user?.staff_profile || user?.staffProfile || {};
  return [user?.position, user?.position_title, user?.position_name, staff.position_name, staff.position_title]
    .map((position) => String(position ?? "").trim().toLowerCase())
    .filter(Boolean);
}

export function isPrivilegedDftcPosition(user) {
  if (!user) return false;
  if (normalizedPositionIds(user).some((id) => PRIVILEGED_POSITION_IDS.has(id))) {
    return true;
  }
  return normalizedPositions(user).some((position) =>
    PRIVILEGED_POSITIONS.has(position) ||
    position.includes("acting section head") ||
    position.includes("section head") ||
    position.includes("division chief") ||
    position.includes("chief")
  );
}

export function isReviewerStaff(staff) {
  if (!staff) return false;
  if (normalizedPositionIds(staff).some((id) => PRIVILEGED_POSITION_IDS.has(id))) {
    return true;
  }
  const role = String(staff.role || staff.position_title || staff.position_name || staff.position || "").trim().toLowerCase();
  return (
    PRIVILEGED_POSITIONS.has(role) ||
    role.includes("acting section head") ||
    role.includes("section head") ||
    role.includes("division chief") ||
    role.includes("chief")
  );
}
