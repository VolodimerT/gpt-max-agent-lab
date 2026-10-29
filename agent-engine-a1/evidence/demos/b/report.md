# A1 local fixture report

Status: BLOCKED

Real SDK Runner; scripted decisions; synthetic source data; no real LLM/provider.

CI is unavailable. Project CI readiness remains unverified; commit and memory data do not establish it. Evidence steps: ci

- repo — VERIFIED: {"has_prs":true,"head":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"synthetic-project"}
  Source: fixture://2c0d42c27cc369c8b00e41a0be0635758a8d8440165139631c0fb63a50590b09/repository
  Evidence SHA256: 5c3ef50b2d04136222fb36a808e7ca0af4660a4ccd5177ea6ec3161adf135b8a
- prs — VERIFIED: {"items":[{"head":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","number":7,"state":"open","title":"Fixture change"}]}
  Source: fixture://2c0d42c27cc369c8b00e41a0be0635758a8d8440165139631c0fb63a50590b09/pull_requests
  Evidence SHA256: e66c774d60f65ce4aa620d78a9030e0ddabe28aa66c922fd2f80af2ed9e4537c
- ci — UNVERIFIED: null
  Source: fixture://2c0d42c27cc369c8b00e41a0be0635758a8d8440165139631c0fb63a50590b09/ci/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
  Evidence SHA256: 0ca1388951af40b06157a7e435fe6dc35860c5dc54dda4ffe5dd7616b35a8600
- commits — VERIFIED: {"message":"Synthetic fixture commit; not a real repository result","sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}
  Source: fixture://2c0d42c27cc369c8b00e41a0be0635758a8d8440165139631c0fb63a50590b09/commits/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
  Evidence SHA256: 78ef0011f0865850b1672470d3e2f3b561c19f421269165d406eace89fe2f7da
- memory — VERIFIED: "CI is a required independent source. Commit metadata cannot establish CI success."
  Source: fixture://2c0d42c27cc369c8b00e41a0be0635758a8d8440165139631c0fb63a50590b09/memory/review_context
  Evidence SHA256: 03061990c37671a086c08dde0eb6d05cb40c51d3d09e16d34e46fdc774af3b47

Unverified sources: ci
