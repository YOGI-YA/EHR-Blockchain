export const EHR_REGISTRY_ABI = [
  "function registerRecord(bytes32 recordId, bytes32 documentHash, bytes32 patientRef, bytes32 hospitalRef) external",
  "function getRecord(bytes32 recordId) external view returns (bytes32 documentHash, bytes32 patientRef, bytes32 hospitalRef, address registeredBy, uint64 registeredAt, bool exists)",
  "function verifyRecordHash(bytes32 recordId, bytes32 expectedHash) external view returns (bool)",
  "function grantAccess(bytes32 patientRef, bytes32 doctorRef, bytes32 scopeRef, uint64 expiresAt) external",
  "function revokeAccess(bytes32 patientRef, bytes32 doctorRef, bytes32 scopeRef) external",
  "function hasAccess(bytes32 patientRef, bytes32 doctorRef, bytes32 recordId) external view returns (bool)",
  "event RecordRegistered(bytes32 indexed recordId, bytes32 indexed documentHash, bytes32 indexed patientRef, bytes32 hospitalRef, address registeredBy, uint256 timestamp)",
  "event AccessGranted(bytes32 indexed patientRef, bytes32 indexed doctorRef, bytes32 indexed scopeRef, uint64 expiresAt, address grantedBy, uint256 timestamp)",
  "event AccessRevoked(bytes32 indexed patientRef, bytes32 indexed doctorRef, bytes32 indexed scopeRef, address revokedBy, uint256 timestamp)",
] as const;
