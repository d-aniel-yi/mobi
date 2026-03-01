import { generateCsvString, copyToClipboard } from './csvUtils';

describe('csvUtils', () => {
  describe('generateCsvString', () => {
    it('should generate a CSV string with headers and data', () => {
      const headers = ['ID', 'Name', 'Value'];
      const dataRows = [
        [1, 'Item A', 100.50],
        [2, 'Item B', 200.759],
      ];
      const expectedCsv = 
`ID,Name,Value
1.00,Item A,100.50
2.00,Item B,200.76`;
      expect(generateCsvString(headers, dataRows)).toBe(expectedCsv);
    });

    it('should handle empty dataRows', () => {
      const headers = ['ID', 'Name', 'Value'];
      const dataRows: (string | number | null | undefined)[][] = [];
      const expectedCsv = 'ID,Name,Value';
      expect(generateCsvString(headers, dataRows)).toBe(expectedCsv);
    });

    it('should handle empty headers and empty dataRows', () => {
      const headers: string[] = [];
      const dataRows: (string | number | null | undefined)[][] = [];
      const expectedCsv = ''; // Or perhaps just a newline if headers always add one? Let's test. Current function makes it empty.
      expect(generateCsvString(headers, dataRows)).toBe(expectedCsv);
    });

    it('should handle null and undefined values in dataRows', () => {
      const headers = ['ID', 'Name', 'Value'];
      const dataRows = [
        [1, null, 100],
        [2, 'Item B', undefined],
      ];
      const expectedCsv = 
`ID,Name,Value
1.00,,100.00
2.00,Item B,`;
      expect(generateCsvString(headers, dataRows)).toBe(expectedCsv);
    });

    it('should escape commas in cell values', () => {
      const headers = ['Description'];
      const dataRows = [
        ['Text, with a comma'],
      ];
      const expectedCsv = 
`Description
"Text, with a comma"`;
      expect(generateCsvString(headers, dataRows)).toBe(expectedCsv);
    });

    it('should escape double quotes in cell values', () => {
      const headers = ['Quote'];
      const dataRows = [
        ['Text with "double quotes"'],
      ];
      const expectedCsv = 
`Quote
"Text with ""double quotes"""`;
      expect(generateCsvString(headers, dataRows)).toBe(expectedCsv);
    });

    it('should escape newlines in cell values', () => {
      const headers = ['Multiline'];
      const dataRows = [
        ['Line 1\nLine 2'],
      ];
      const expectedCsv = 
`Multiline
"Line 1\nLine 2"`; // The actual newline character \n
      expect(generateCsvString(headers, dataRows)).toBe(expectedCsv);
    });

    it('should handle numbers and format them to two decimal places', () => {
      const headers = ['Price', 'Quantity'];
      const dataRows = [
        [99.99, 1],
        [123.456, 2.5],
        [78, 3.000]
      ];
      const expectedCsv = 
`Price,Quantity
99.99,1.00
123.46,2.50
78.00,3.00`;
      expect(generateCsvString(headers, dataRows)).toBe(expectedCsv);
    });

    it('should include summary rows with a blank line separator', () => {
      const headers = ['Category', 'Total'];
      const dataRows = [
        ['A', 10],
        ['B', 20],
      ];
      const summaryRows = [
        ['Grand Total', 30],
      ];
      const expectedCsv = 
`Category,Total
A,10.00
B,20.00

Grand Total,30.00`;
      expect(generateCsvString(headers, dataRows, summaryRows)).toBe(expectedCsv);
    });

    it('should handle empty summaryRows gracefully', () => {
      const headers = ['Category', 'Total'];
      const dataRows = [
        ['A', 10],
        ['B', 20],
      ];
      const summaryRows: (string | number | null | undefined)[][] = [];
      const expectedCsv = 
`Category,Total
A,10.00
B,20.00`;
      expect(generateCsvString(headers, dataRows, summaryRows)).toBe(expectedCsv);
    });

    it('should handle summary rows when dataRows is empty', () => {
      const headers = ['Category', 'Total'];
      const dataRows: (string | number | null | undefined)[][] = [];
      const summaryRows = [
        ['Grand Total', 0],
      ];
      const expectedCsv = 
`Category,Total

Grand Total,0.00`;
      expect(generateCsvString(headers, dataRows, summaryRows)).toBe(expectedCsv);
    });

    it('should handle special characters in headers', () => {
      const headers = ['Name, Alias', '"Quoted" Header'];
      const dataRows = [
        ['Data1', 'Data2'],
      ];
      const expectedCsv = 
`"Name, Alias","""Quoted"" Header"
Data1,Data2`;
      expect(generateCsvString(headers, dataRows)).toBe(expectedCsv);
    });
  });

  describe('copyToClipboard', () => {
    let mockWriteText: jest.Mock;
    let mockExecCommand: jest.Mock;
    let originalNavigator: Navigator;
    let originalDocument: Document;

    beforeEach(() => {
      // Mock navigator.clipboard
      mockWriteText = jest.fn();
      originalNavigator = global.navigator;
      Object.defineProperty(global, 'navigator', {
        value: {
          clipboard: {
            writeText: mockWriteText,
          },
        },
        writable: true,
        configurable: true,
      });

      // Mock document.execCommand and related DOM manipulation
      mockExecCommand = jest.fn();
      originalDocument = global.document;

      // Define a shared mock text area to check its parentNode status
      const mockTextAreaInstance = {
        value: '',
        style: { position: '', left: '', top: '' },
        focus: jest.fn(),
        select: jest.fn(),
        parentNode: null as (Node | null), // Initialize parentNode
      };

      Object.defineProperty(global, 'document', {
        value: {
          // Keep original document properties that we don't mock, if any exist and are needed.
          // However, for a focused unit test, explicitly mocking what's used is often clearer.
          // For simplicity here, we assume originalDocument doesn't have conflicting vital props.
          // ...originalDocument, 
          createElement: jest.fn().mockImplementation((tagName) => {
            if (tagName === 'textarea') {
              // Reset parentNode for each creation if the instance is reused, though new instance per call is typical
              mockTextAreaInstance.parentNode = null;
              return mockTextAreaInstance;
            }
            return originalDocument.createElement(tagName); // Fallback for other elements
          }),
          body: {
            // ...originalDocument.body, // Similar to above, be cautious with spreading real DOM objects
            appendChild: jest.fn().mockImplementation(node => {
              if (node === mockTextAreaInstance) { // Check if it's our specific mock textarea
                node.parentNode = global.document.body; // Simulate DOM append
              }
              // For other nodes, or if a more generic mock is needed:
              // if (node && typeof node === 'object') { node.parentNode = global.document.body; }
            }),
            removeChild: jest.fn().mockImplementation(node => {
              if (node === mockTextAreaInstance && node.parentNode === global.document.body) {
                node.parentNode = null; // Simulate DOM removal
              }
               // For other nodes, or if a more generic mock is needed:
              // if (node && typeof node === 'object') { node.parentNode = null; }
            }),
            // Ensure other properties of document.body used by tests are present if any
            // For example, if other tests rely on document.body.classList, etc.
          },
          execCommand: mockExecCommand,
        },
        writable: true,
        configurable: true,
      });
    });

    afterEach(() => {
      // Restore original navigator and document
      Object.defineProperty(global, 'navigator', {
        value: originalNavigator,
        writable: true,
        configurable: true,
      });
      Object.defineProperty(global, 'document', {
        value: originalDocument,
        writable: true,
        configurable: true,
      });
      jest.clearAllMocks();
    });

    it('should use navigator.clipboard.writeText if available', async () => {
      const content = 'test content';
      mockWriteText.mockResolvedValue(undefined);

      await copyToClipboard(content);

      expect(mockWriteText).toHaveBeenCalledWith(content);
      expect(mockExecCommand).not.toHaveBeenCalled();
    });

    it('should resolve if navigator.clipboard.writeText succeeds', async () => {
      const content = 'test content';
      mockWriteText.mockResolvedValue(undefined);

      await expect(copyToClipboard(content)).resolves.toBeUndefined();
    });

    it('should reject if navigator.clipboard.writeText fails', async () => {
      const content = 'test content';
      const error = new Error('Write failed');
      mockWriteText.mockRejectedValue(error);

      await expect(copyToClipboard(content)).rejects.toThrow('Write failed');
    });

    describe('fallback mechanism (document.execCommand)', () => {
      beforeEach(() => {
        // Force fallback by removing navigator.clipboard
        Object.defineProperty(global.navigator, 'clipboard', {
            value: undefined,
            writable: true,
            configurable: true,
        });
      });

      it('should use document.execCommand as a fallback', async () => {
        const content = 'test fallback content';
        mockExecCommand.mockReturnValue(true); // Simulate successful copy

        await copyToClipboard(content);

        expect(global.document.createElement).toHaveBeenCalledWith('textarea');
        // It would be good to assert the textarea value was set if we could capture the mockTextArea instance here
        // For now, we rely on execCommand being called as an indicator it got that far.
        expect(global.document.body.appendChild).toHaveBeenCalled();
        expect(mockExecCommand).toHaveBeenCalledWith('copy');
        expect(global.document.body.removeChild).toHaveBeenCalled();
      });

      it('should resolve if document.execCommand succeeds', async () => {
        const content = 'test fallback success';
        mockExecCommand.mockReturnValue(true);

        await expect(copyToClipboard(content)).resolves.toBeUndefined();
      });

      it('should reject if document.execCommand fails', async () => {
        const content = 'test fallback failure';
        mockExecCommand.mockReturnValue(false); // Simulate unsuccessful copy

        await expect(copyToClipboard(content)).rejects.toThrow('Copy command was unsuccessful');
      });

      it('should reject if document.execCommand throws an error', async () => {
        const content = 'test fallback error';
        const error = new Error('ExecCommand error');
        mockExecCommand.mockImplementation(() => { throw error; });

        await expect(copyToClipboard(content)).rejects.toThrow('ExecCommand error');
      });

      it('should ensure textarea is removed even if execCommand fails', async () => {
        const content = 'test removal on failure';
        mockExecCommand.mockReturnValue(false);
        try {
          await copyToClipboard(content);
        // eslint-disable-next-line no-empty
        } catch (e) {}
        expect(global.document.body.removeChild).toHaveBeenCalled();
      });

       it('should ensure textarea is removed even if execCommand throws', async () => {
        const content = 'test removal on throw';
        mockExecCommand.mockImplementation(() => { throw new Error('Exec errored'); });
        try {
          await copyToClipboard(content);
        // eslint-disable-next-line no-empty
        } catch (e) {}
        expect(global.document.body.removeChild).toHaveBeenCalled();
      });
    });
  });
}); 