@echo off
REM Runs pytest specifically for the measurement_processing_service tests.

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

REM Run pytest for the specific test file
echo Running tests for measurement_processing_service...
pytest -v tests/services/test_measurement_processing_service.py
set TEST_EXIT_CODE=%errorlevel%

REM Change back to the root directory
cd ..

echo Test run finished.
exit /b %TEST_EXIT_CODE% 