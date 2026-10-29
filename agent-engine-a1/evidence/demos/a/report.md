# A1 local fixture report

Status: COMPLETED

Real SDK Runner; scripted decisions; synthetic source data; no real LLM/provider.

CI reports success for the discovered PR head. Evidence steps: ci, prs

- repo — VERIFIED: {"has_prs":true,"head":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"synthetic-project"}
  Source: fixture://552c80d3d6240c0c9e5a768ecd95e50311151c7e6050299d1b278e2549b316ff/repository
  Evidence SHA256: 40f89fca362c2c3f1f69c702c751adc16df0e14e66cebbb53eceed2ac687b004
- prs — VERIFIED: {"items":[{"head":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","number":7,"state":"open","title":"Fixture change"}]}
  Source: fixture://552c80d3d6240c0c9e5a768ecd95e50311151c7e6050299d1b278e2549b316ff/pull_requests
  Evidence SHA256: 892c38e43171a4b78cd2ae24ee34ea432efd45d17871c66555a771673003c9f4
- ci — VERIFIED: {"checks":["fixture-unit","fixture-build"],"commit_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","conclusion":"success"}
  Source: fixture://552c80d3d6240c0c9e5a768ecd95e50311151c7e6050299d1b278e2549b316ff/ci/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
  Evidence SHA256: 67126ec0a73bb7e76e3b98767d68a15d92184f4bccc38dcdb21cef8e6d3fc81f
