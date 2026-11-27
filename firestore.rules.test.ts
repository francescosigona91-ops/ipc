import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');
const blueprint = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf-8')
) as {
  entities: Record<string, { required?: string[]; properties: Record<string, unknown> }>;
  firestore: Record<string, unknown>;
};

test('firestore.rules enforces global safety net, rules_version 2, and all blueprint collections', () => {
  assert.match(rulesText, /rules_version = '2';/);
  assert.match(rulesText, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  assert.match(rulesText, /match \/rooms\/\{roomId\}/);
  assert.match(rulesText, /match \/members\/\{memberId\}/);
  assert.match(rulesText, /match \/meta\/presence/);

  assert.ok(blueprint.firestore['/rooms/{roomId}']);
  assert.ok(blueprint.firestore['/rooms/{roomId}/members/{memberId}']);
  assert.ok(blueprint.firestore['/rooms/{roomId}/meta/presence']);
});

test('Dirty Dozen security invariants are structurally enforced in firestore.rules', () => {
  // 1 & 2. Email verified check + hardcoded root admin email check
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /request\.auth\.token\.email == 'francescosigona91@gmail\.com'/);

  // 3 & 4. Prevent self-approval & self-assigned admin/intermedio roles on member creation
  assert.match(rulesText, /incoming\(\)\.status == 'pending'/);
  assert.match(rulesText, /incoming\(\)\.role == 'base'/);

  // 5. Per-user department isolation on ordersByDepartment
  assert.match(rulesText, /onlyAllowedDepartmentsChanged\(m\)/);
  assert.match(rulesText, /memberAllowsDepartment\(m, 'negozio'\)/);
  assert.match(rulesText, /memberAllowsDepartment\(m, 'laboratorio'\)/);
  assert.match(rulesText, /memberAllowsDepartment\(m, 'cucina'\)/);

  // 6. PII Isolation on members (only owner or root admin for get/list; 0 get() calls in allow list)
  assert.match(rulesText, /allow get:[^;]*isOwner\(memberId\) \|\| isRootAdmin\(\)/);
  assert.match(rulesText, /allow list:[^;]*isRootAdmin\(\) \|\| resource\.data\.uid == request\.auth\.uid/);

  // 7. Shadow update guards (hasOnly / affectedKeys)
  assert.match(rulesText, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesText, /affectedKeys\(\)\.hasOnly\(/);

  // 8. Server timestamp enforcement
  assert.match(rulesText, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.updatedAt == request\.time/);

  // 9. Admin member deletion guard & root admin protection
  assert.match(rulesText, /allow delete: if isValidRoomCode\(roomId\)/);
  assert.match(rulesText, /existing\(\)\.email\.lower\(\) != 'francescosigona91@gmail\.com'/);

  // 10. Approved status gate for room reads and operational writes
  assert.match(rulesText, /status == 'approved'/);

  // 11. Path variable ID & RoomCode regex/size hardening
  assert.match(rulesText, /isValidId\(memberId\)/);
  assert.match(rulesText, /isValidRoomCode\(roomId\)/);

  // 12. Room deletion restricted strictly to root admin
  assert.match(rulesText, /allow delete: if isValidRoomCode\(roomId\) && isRootAdmin\(\);/);

  // 13. v1.9.0 branches & blueprint fields: Pane, locks/messages, Lab production, Gastronomia picks
  assert.match(rulesText, /'paneState'/);
  assert.match(rulesText, /'orderLocks'/);
  assert.match(rulesText, /'adminMessages'/);
  assert.match(rulesText, /'labProduction'/);
  assert.match(rulesText, /'gastronomiaPickLogs'/);
  assert.ok(blueprint.entities.Room.properties.paneState);
  assert.ok(blueprint.entities.Room.properties.orderLocks);
  assert.ok(blueprint.entities.Room.properties.adminMessages);
  assert.ok(blueprint.entities.Room.properties.labProduction);
  assert.ok(blueprint.entities.Room.properties.gastronomiaPickLogs);

  // 14. Unbounded 30-day Gastronomia lists (no quantitative .size() <= caps) and Intermedio privilege guards
  assert.doesNotMatch(rulesText, /data\.labProduction\.size\(\)\s*<=/);
  assert.doesNotMatch(rulesText, /data\.gastronomiaPickLogs\.size\(\)\s*<=/);
  assert.doesNotMatch(rulesText, /data\.suppliers\.size\(\)\s*<=/);
  assert.doesNotMatch(rulesText, /data\.closingCatalog\.size\(\)\s*<=/);
  assert.doesNotMatch(rulesText, /data\.closingCounts\.keys\(\)\.size\(\)\s*<=/);
  assert.doesNotMatch(rulesText, /data\.adminMessages\.size\(\)\s*<=/);
  assert.doesNotMatch(rulesText, /data\.users\.keys\(\)\.size\(\)\s*<=/);
  assert.match(rulesText, /memberHasIntermedioPrivilege\(m, roomData, 'orders_clear'\)/);
  assert.match(rulesText, /isApprovedIntermedioAccessManager\(roomId\)/);
  assert.match(rulesText, /function isApprovedIntermedio\(roomId\)/);
  assert.match(rulesText, /isApprovedIntermedio\(roomId\)[\s\S]*'suppliers'[\s\S]*'extraSuppliersByDay'[\s\S]*'closingCatalog'/);
  assert.match(rulesText, /incoming\(\)\.gastronomiaPickLogs\[0\]\.targetDepartment/);
  assert.match(
    rulesText,
    /canMemberEditOrders\(roomId, roomData\)\s*\{[\s\S]*onlyAllowedDepartmentsChanged\(m\)/
  );
  assert.match(
    rulesText,
    /hasIntermedioRoomPrivilege\(roomId, existing\(\), 'manage_products'\)\s*&& incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(\[\s*'suppliers',\s*'ordersByDepartment',\s*'orderLocks',\s*'schemaVersion',\s*'updatedAt'\s*\]\)/
  );
  assert.match(
    rulesText,
    /hasIntermedioRoomPrivilege\(roomId, existing\(\), 'manage_suppliers_calendar'\)\s*&& incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(\[\s*'suppliers',\s*'ordersByDepartment',\s*'orderLocks',\s*'extraSuppliersByDay',\s*'schemaVersion',\s*'updatedAt'\s*\]\)/
  );
  assert.match(rulesText, /m\.customPrivileges is list/);
  assert.match(rulesText, /data\.adminEmail\.lower\(\) == 'francescosigona91@gmail\.com'/);

  // 15. Magazzino/Dispensa departmentStock & Venduto soldLogs rules + blueprint alignment (no quantitative size caps)
  assert.match(rulesText, /'departmentStock'/);
  assert.match(rulesText, /'soldLogs'/);
  assert.match(rulesText, /onlyAllowedDepartmentStockChanged\(m\)/);
  assert.doesNotMatch(rulesText, /data\.departmentStock\.negozio\.size\(\)\s*<=/);
  assert.doesNotMatch(rulesText, /data\.departmentStock\.cucina\.size\(\)\s*<=/);
  assert.doesNotMatch(rulesText, /data\.soldLogs\.size\(\)\s*<=/);
  assert.ok(blueprint.entities.Room.properties.departmentStock);
  assert.ok(blueprint.entities.Room.properties.soldLogs);

  // 16. Symmetric per-tab managementLocks mutual exclusion guards & blueprint alignment
  assert.match(rulesText, /'managementLocks'/);
  assert.match(rulesText, /isValidManagementLockEntry\(/);
  assert.match(rulesText, /hasNoForeignManagementLock\(/);
  assert.match(rulesText, /isExpiredOrMalformedManagementLock\(/);
  assert.match(rulesText, /validExpiredCleanup/);
  assert.match(rulesText, /hasNoForeignRoomManagementLock\(/);
  assert.match(rulesText, /canUpdateManagementLocks\(/);
  assert.match(rulesText, /adminUpdateRespectsManagementLocks\(/);
  assert.ok(blueprint.entities.Room.properties.managementLocks);

  // 17. Combined Gestione Prodotti + Fornitori save branch, Intermedio lock-bypass (always save), and list/adminEmail hardening
  assert.match(
    rulesText,
    /hasIntermedioRoomPrivilege\(roomId, existing\(\), 'manage_products'\)\s*&& hasIntermedioRoomPrivilege\(roomId, existing\(\), 'manage_suppliers_calendar'\)\s*&& incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(\[\s*'suppliers',\s*'ordersByDepartment',\s*'orderLocks',\s*'extraSuppliersByDay',\s*'schemaVersion',\s*'updatedAt'\s*\]\)/
  );
  const intermedioRoomBranches = rulesText.match(/\/\/ K0\. Unconditional write permissions[\s\S]*?allow delete: if isValidRoomCode/);
  assert.ok(intermedioRoomBranches && !/hasNoForeignManagementLock/.test(intermedioRoomBranches[0]));
  const intermedioMemberBranches = rulesText.match(/isApprovedIntermedioManager\(roomId\)\s*&& existing\(\)\.email[\s\S]*?allow delete: if isValidRoomCode/);
  assert.ok(intermedioMemberBranches && !/hasNoForeignRoomManagementLock/.test(intermedioMemberBranches[0]));
  assert.match(rulesText, /data\.adminEmail\.size\(\)\s*>=\s*3/);
  assert.match(rulesText, /existing\(\)\.status == 'approved'[\s\S]*affectedKeys\(\)\.hasOnly\(\['name', 'updatedAt'\]\)/);
  assert.match(rulesText, /'intermediatePrivileges' in roomData/);
  assert.match(rulesText, /'ordersByDepartment' in existing\(\)/);
  const listMatch = rulesText.match(/match \/members\/\{memberId\}[\s\S]*?(allow list:[^;]+;)/);
  assert.ok(listMatch && /resource\.data\.uid/.test(listMatch[1]) && !/\b(get|exists)\(/.test(listMatch[1]));

  // 18. Regression guard: no unguarded let binding on optional incoming() fields that would crash CEL before later || branches
  assert.doesNotMatch(rulesText, /let\s+nextLocks\s*=\s*incoming\(\)\.managementLocks/);
  assert.doesNotMatch(rulesText, /let\s+nextStock\s*=\s*incoming\(\)\.departmentStock;/);
  assert.match(
    rulesText,
    /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(\['managementLocks', 'updatedAt'\]\)\s*&&\s*canUpdateManagementLocks\(roomId\)/
  );
});
