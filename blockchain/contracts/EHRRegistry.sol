// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title EHRRegistry
 * @notice Stores tamper-evident cryptographic record hashes, opaque references,
 *         and patient-controlled access permissions without any on-chain PII.
 */
contract EHRRegistry {
    error Unauthorized();
    error ZeroAddress();
    error InvalidInput();
    error RecordAlreadyExists(bytes32 recordId);
    error PermissionNotActive();

    struct RecordEntry {
        bytes32 documentHash;
        bytes32 patientRef;
        bytes32 hospitalRef;
        address registeredBy;
        uint64 registeredAt;
        bool exists;
    }

    struct PermissionEntry {
        uint64 grantedAt;
        uint64 expiresAt;
        bool active;
    }

    address public owner;
    mapping(address => bool) public authorizedRegistrars;
    mapping(bytes32 => RecordEntry) private records;
    mapping(bytes32 => PermissionEntry) private permissions;

    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event RegistrarStatusChanged(address indexed registrar, bool authorized);
    event RecordRegistered(
        bytes32 indexed recordId,
        bytes32 indexed documentHash,
        bytes32 indexed patientRef,
        bytes32 hospitalRef,
        address registeredBy,
        uint256 timestamp
    );
    event AccessGranted(
        bytes32 indexed patientRef,
        bytes32 indexed doctorRef,
        bytes32 indexed scopeRef,
        uint64 expiresAt,
        address grantedBy,
        uint256 timestamp
    );
    event AccessRevoked(
        bytes32 indexed patientRef,
        bytes32 indexed doctorRef,
        bytes32 indexed scopeRef,
        address revokedBy,
        uint256 timestamp
    );

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    modifier onlyRegistrar() {
        if (!authorizedRegistrars[msg.sender]) revert Unauthorized();
        _;
    }

    constructor() {
        owner = msg.sender;
        authorizedRegistrars[msg.sender] = true;
        emit OwnershipTransferred(address(0), msg.sender);
        emit RegistrarStatusChanged(msg.sender, true);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        address previous = owner;
        owner = newOwner;
        emit OwnershipTransferred(previous, newOwner);
    }

    function setRegistrar(address registrar, bool authorized) external onlyOwner {
        if (registrar == address(0)) revert ZeroAddress();
        authorizedRegistrars[registrar] = authorized;
        emit RegistrarStatusChanged(registrar, authorized);
    }

    function registerRecord(
        bytes32 recordId,
        bytes32 documentHash,
        bytes32 patientRef,
        bytes32 hospitalRef
    ) external onlyRegistrar {
        if (
            recordId == bytes32(0) ||
            documentHash == bytes32(0) ||
            patientRef == bytes32(0) ||
            hospitalRef == bytes32(0)
        ) {
            revert InvalidInput();
        }
        if (records[recordId].exists) {
            revert RecordAlreadyExists(recordId);
        }

        records[recordId] = RecordEntry({
            documentHash: documentHash,
            patientRef: patientRef,
            hospitalRef: hospitalRef,
            registeredBy: msg.sender,
            registeredAt: uint64(block.timestamp),
            exists: true
        });

        emit RecordRegistered(
            recordId,
            documentHash,
            patientRef,
            hospitalRef,
            msg.sender,
            block.timestamp
        );
    }

    function getRecord(
        bytes32 recordId
    )
        external
        view
        returns (
            bytes32 documentHash,
            bytes32 patientRef,
            bytes32 hospitalRef,
            address registeredBy,
            uint64 registeredAt,
            bool exists
        )
    {
        RecordEntry storage entry = records[recordId];
        return (
            entry.documentHash,
            entry.patientRef,
            entry.hospitalRef,
            entry.registeredBy,
            entry.registeredAt,
            entry.exists
        );
    }

    function verifyRecordHash(
        bytes32 recordId,
        bytes32 expectedHash
    ) external view returns (bool) {
        RecordEntry storage entry = records[recordId];
        return entry.exists && entry.documentHash == expectedHash;
    }

    function _permissionKey(
        bytes32 patientRef,
        bytes32 doctorRef,
        bytes32 scopeRef
    ) private pure returns (bytes32) {
        return keccak256(abi.encodePacked(patientRef, doctorRef, scopeRef));
    }

    function grantAccess(
        bytes32 patientRef,
        bytes32 doctorRef,
        bytes32 scopeRef,
        uint64 expiresAt
    ) external onlyRegistrar {
        if (
            patientRef == bytes32(0) ||
            doctorRef == bytes32(0) ||
            expiresAt <= block.timestamp
        ) {
            revert InvalidInput();
        }

        bytes32 key = _permissionKey(patientRef, doctorRef, scopeRef);
        permissions[key] = PermissionEntry({
            grantedAt: uint64(block.timestamp),
            expiresAt: expiresAt,
            active: true
        });

        emit AccessGranted(
            patientRef,
            doctorRef,
            scopeRef,
            expiresAt,
            msg.sender,
            block.timestamp
        );
    }

    function revokeAccess(
        bytes32 patientRef,
        bytes32 doctorRef,
        bytes32 scopeRef
    ) external onlyRegistrar {
        bytes32 key = _permissionKey(patientRef, doctorRef, scopeRef);
        PermissionEntry storage entry = permissions[key];
        if (!entry.active) revert PermissionNotActive();

        entry.active = false;

        emit AccessRevoked(
            patientRef,
            doctorRef,
            scopeRef,
            msg.sender,
            block.timestamp
        );
    }

    function hasAccess(
        bytes32 patientRef,
        bytes32 doctorRef,
        bytes32 recordId
    ) external view returns (bool) {
        PermissionEntry storage allScope = permissions[
            _permissionKey(patientRef, doctorRef, bytes32(0))
        ];
        if (allScope.active && block.timestamp <= allScope.expiresAt) {
            return true;
        }

        if (recordId != bytes32(0)) {
            PermissionEntry storage specificScope = permissions[
                _permissionKey(patientRef, doctorRef, recordId)
            ];
            if (
                specificScope.active &&
                block.timestamp <= specificScope.expiresAt
            ) {
                return true;
            }
        }

        return false;
    }
}
