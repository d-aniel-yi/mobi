@echo off
REM Runs the full backend pytest suite and generates a coverage report.

REM Change to the backend directory
echo Changing to backend directory...
cd backend
if errorlevel 1 (
    echo ERROR: Could not change to backend directory.
    exit /b 1
)

REM Set PYTHONPATH to include the current directory (backend)
REM Ensure Python and packages are available in the system PATH
set PYTHONPATH=.

REM Run pytest with coverage for the 'app' package
echo Running full backend test suite with coverage...
pytest -v --cov=app --cov-report term-missing
set TEST_EXIT_CODE=%errorlevel%

REM Change back to the root directory
cd ..

echo Test and coverage run finished.
exit /b %TEST_EXIT_CODE% 