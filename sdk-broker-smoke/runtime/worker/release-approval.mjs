// Explicit owner chat reply recorded by the release operator; not an OS or MCP approval.
export const approvalRecordHash="a96344cf8d3b4c6d15598ef53089a0df9d2ee17a3546baafe224071106a2061f";
export default {
  "format": "gptmax.owner-release-attestation.v1",
  "project_id": "06d77fbe09835479922be4328d517c1a",
  "owner_actor_id": "pvzNAGyK8E4Tcxc7UNpomK6yQpJBsDFjsyTolvW2zFhCYGna9XIBjs",
  "profile": {
    "id": "gptmax.supervised.1.0",
    "library_file_id": "libfile_6a639b132638819187243df1039428d2",
    "library_version": 2,
    "sha256": "66b3d936c79820c68ae1536206425f624d6f4d2bcb9f53040b7cdd1ca845a986"
  },
  "confirmation": {
    "authority": "owner_chat_reply_recorded_by_release_operator",
    "question": "Следующий шаг для stable: **подтверждаете корректность существующего Android-результата от 26.10 в 16:25 по Киеву и принимаете [ограниченный профиль 1.0](https://chatgpt.com/library?file_id=libfile_6a639b132638819187243df1039428d2&account_id=personal)?** Повторять тест не нужно. Это личная приёмка: серверный PASS её не заменяет.",
    "question_sha256": "02f6c01258362bbf872c4a2af51ed2643739742d98d72f5c2de23c6390b4236d",
    "reply": "Да продолжаем",
    "reply_sha256": "02866f05ea001198a74d1edef216826c0030b3102e0a866a97cacd79c4fe69f8",
    "local_date": "2026-10-26",
    "timezone": "Europe/Kiev",
    "message_id": null,
    "independent_platform_attestation": false
  },
  "android_baseline": {
    "context_request_id": "f8d8c2e952aa4833a2f385b78a891a3a",
    "release_request_id": "0471ecb0be3c41a2bbe0032a341fccad",
    "revision": 14,
    "build_version": "1.0.0-rc.10",
    "source_tree_sha256": "1f452cf2960b3d0bb18a38145be744d45a4da3866aa62f301765898d0e26a105",
    "receipt_hash": "fe7516e803bc897ea45674965462b2bc50b2a5b35ae1be6598f0e497e1b84627"
  },
  "validated_base": {
    "commit": "f76d80675c768ffff2b41c53cbf167fab1ddf233",
    "release_request_id": "0f2f735964d744959381cddb220cc2c1",
    "revision": 14,
    "build_version": "1.0.0-rc.11",
    "source_tree_sha256": "813c179e5a3cdf5d1effc02fe705f921ab8b155ad9da481664e8b96d20cb5a35",
    "receipt_hash": "6d8a20c167d3e9543e9878822b5ebcea7f31e40819605a88624235672318fa00"
  },
  "agent": {
    "task_id": "f49745f6d036c4498407ab748f3ccb2f",
    "handoff_revision": 10
  },
  "excluded_capabilities": {
    "external_dispatch": false,
    "hosted_inference": false,
    "automatic_chat_capture": false,
    "semantic_search": false,
    "active_schedules": false,
    "sdk_lab_authorised": false
  }
};
