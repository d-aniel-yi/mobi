from setuptools import setup, find_packages
from Cython.Build import cythonize
import numpy

# Define the extension module
extension_modules = cythonize(
    ["app/services/path_optimizer_cy.pyx"], # Path to your .pyx file
    compiler_directives={'language_level': "3"} # Specify Python 3 syntax
)

setup(
    name="mobi_backend",
    version="0.1.0",
    packages=find_packages(),
    install_requires=[],  # Dependencies are already installed in requirements.txt
    ext_modules=extension_modules,
    include_dirs=[numpy.get_include()], # Important: Include NumPy headers
    python_requires=">=3.8",
) 