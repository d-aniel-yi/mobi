/**
 * Escapes a string for CSV cell content.
 * - Doubles internal double quotes.
 * - Wraps the result in double quotes.
 * @param cellValue The value of the cell.
 * @returns The escaped and quoted CSV cell string.
 */
const escapeCsvCell = (cellValue: string | number | null | undefined): string => {
  const stringValue = String(cellValue ?? ''); // Convert null/undefined to empty string
  // Replace single double quotes with two double quotes, then wrap in quotes
  const escapedValue = stringValue.replace(/"/g, '""');
  return `"${escapedValue}"`;
};

/**
 * Generates a CSV string from the provided headers, data rows, and optional summary rows.
 * 
 * @param headers Array of column headers
 * @param dataRows 2D array of data (rows with columns)
 * @param summaryRows Optional 2D array of summary data rows
 * @returns CSV-formatted string
 */
export const generateCsvString = (headers: string[], dataRows: (string | number | null | undefined)[][], summaryRows?: (string | number | null | undefined)[][]): string => {
  // Format a cell value to be CSV-safe
  const formatCell = (value: string | number | null | undefined): string => {
    if (value === null || value === undefined) {
      return '';
    }
    const strValue = typeof value === 'number' ? value.toFixed(2) : String(value);

    // Escape quotes and wrap in quotes if contains comma or quote
    if (strValue.includes(',') || strValue.includes('"') || strValue.includes('\n')) {
      return `"${strValue.replace(/"/g, '""')}"`;
    }
    return strValue;
  };

  // Generate header row
  const headerRow = headers.map(formatCell).join(',');

  // Generate data rows
  const formattedDataRows = dataRows.map(row => row.map(formatCell).join(','));

  // Generate summary rows if provided
  const formattedSummaryRows = summaryRows ? summaryRows.map(row => row.map(formatCell).join(',')) : [];

  // Combine all rows
  const allRows = [headerRow, ...formattedDataRows];

  // Add a blank row between data and summary if summary exists
  if (formattedSummaryRows.length > 0) {
    allRows.push('');
    allRows.push(...formattedSummaryRows);
  }
  return allRows.join('\n');
};

/**
 * Copies the provided content to the clipboard.
 * 
 * @param content String content to copy
 * @returns Promise that resolves when copy is successful
 */
export const copyToClipboard = async (content: string): Promise<void> => {
  if (navigator.clipboard) {
    // Modern API
    return navigator.clipboard.writeText(content);
  } else {
    // Fallback method
    let textArea: HTMLTextAreaElement | null = null;
    return new Promise((resolve, reject) => {
      try {
        textArea = document.createElement('textarea');
        textArea.value = content;

        // Make the textarea hidden
        textArea.style.position = 'fixed';
        textArea.style.left = '-999999px';
        textArea.style.top = '-999999px';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        const successful = document.execCommand('copy');
        if (successful) {
          resolve();
        } else {
          reject(new Error('Copy command was unsuccessful'));
        }
      } catch (err) {
        reject(err);
      } finally {
        if (textArea && textArea.parentNode === document.body) {
          document.body.removeChild(textArea);
        }
      }
    });
  }
};