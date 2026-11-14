.PHONY: unit regression postgres-qa build start-lab-dependencies stack-qa restore-drill ci
PYTHON ?= python3
unit:
	cd ../.. && PYTHONPATH=infra/ai-hub:agent-engine-a1:android-control-a3 $(PYTHON) -B -m unittest discover -s infra/ai-hub/tests -p 'test_*.py' -v
	cd ../.. && PYTHONPATH=infra/ai-hub:agent-engine-a1:android-control-a3 $(PYTHON) -O -B -m unittest discover -s infra/ai-hub/tests -p 'test_*.py' -v
regression:
	cd ../../agent-engine-a1 && $(PYTHON) -B -m unittest discover -s tests -v
	cd ../.. && $(PYTHON) -B -m unittest discover -s android-control-a3 -v
postgres-qa:
	cd ../.. && PYTHONPATH="infra/ai-hub:agent-engine-a1:android-control-a3$${PYTHONPATH:+:$$PYTHONPATH}" $(PYTHON) -B infra/ai-hub/tests/postgres_qa.py
build:
	docker compose config --quiet
	docker compose build
start-lab-dependencies:
	chmod 644 Caddyfile scripts/redis-start.sh
	docker compose up -d --wait --wait-timeout 45 postgres redis
	docker compose run --rm init-state
	docker compose run --rm migrate
	docker compose up -d --wait --wait-timeout 45 api ingress
stack-qa:
	$(PYTHON) -B tests/stack_qa.py "$(HUB_ENV)" "$(QA_OUTPUT)"
restore-drill:
	$(PYTHON) -B tests/restore_drill.py "$(HUB_ENV)" "$(RESTORE_PRIVATE)" "$(QA_OUTPUT)"
ci:
	sh scripts/ci-lab.sh "$(PRIVATE_NEW)" "$(QA_OUTPUT)"
