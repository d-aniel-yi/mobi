/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useState } from 'react';
import { Box, Typography, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TableFooter, Paper, CircularProgress, Alert, Button, Snackbar } from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import { useAppSelector } from '@core/hooks/redux';
import { generateCsvString, copyToClipboard } from '@core/utils/csvUtils';
import { FolderMeasurementData, FolderMeasurementRow } from '@core/store/slices/folderMeasurementSlice';

const FolderMeasurementsTable: React.FC = () => {
  const folderData = useAppSelector(state => state.folderMeasurement.folderMeasurements) as FolderMeasurementData;
  const isLoading = useAppSelector(state => state.folderMeasurement.isFetchingFolderMeasurements);
  const error = useAppSelector(state => state.folderMeasurement.folderMeasurementsError);
  const [copySuccess, setCopySuccess] = useState(false);

  if (isLoading) {
    return <Box sx={{
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      height: '100%',
      p: 3
    }}>
                <CircularProgress />
            </Box>;
  }
  if (error) {
    return <Box sx={{
      p: 2
    }}>
                <Alert severity="error">Error fetching folder measurements: {error}</Alert>
            </Box>;
  }
  if (!folderData || folderData.rows.length === 0) {
    return <Box sx={{
      p: 2,
      textAlign: 'center',
      height: '100%',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center'
    }}>
                <Typography variant="body2" color="text.secondary" sx={{
        opacity: 0.7
      }}>
                    No measurements found for this folder, or folder is empty.
                </Typography>
            </Box>;
  }
  const copyFolderDataToClipboard = () => {
    if (!folderData) return;
    const {
      columns,
      rows,
      summary
    } = folderData;
    const headers: string[] = ['Image Name', ...columns];
    const dataRowsForCsv: (string | number | null | undefined)[][] = rows.map((row: FolderMeasurementRow) => {
      const rowData: (string | number | null | undefined)[] = [row.imageName];
      columns.forEach((colName: string) => {
        const value = row[colName];
        rowData.push(value);
      });
      return rowData;
    });
    const summaryRowMean: (string | number | null | undefined)[] = ['Average'];
    columns.forEach((colName: string) => {
      summaryRowMean.push(summary[colName]?.mean);
    });
    const summaryRowsForCsv: (string | number | null | undefined)[][] = [summaryRowMean];
    const csvContent = generateCsvString(headers, dataRowsForCsv, summaryRowsForCsv);
    copyToClipboard(csvContent).then(() => {
      setCopySuccess(true);
    }).catch((err: any) => {
      console.error('Failed to copy folder measurements to clipboard:', err);
    });
  };
  return <Box sx={{
    height: '100%',
    display: 'flex',
    flexDirection: 'column'
  }}>
            <Box sx={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      py: 0.5,
      px: 2,
      borderBottom: 1,
      borderColor: 'divider',
      bgcolor: 'background.paper',
      flexShrink: 0
    }}>
                <Typography variant="subtitle2" sx={{
        fontWeight: 'bold'
      }}>
                  {folderData.rows.length} Image{folderData.rows.length !== 1 ? 's' : ''} Found
                </Typography>
                
                <Button size="small" variant="outlined" startIcon={<ContentCopyIcon fontSize="inherit" />} onClick={copyFolderDataToClipboard} disabled={folderData.rows.length === 0} sx={{
        fontSize: '0.75rem'
      }}>
                  Copy Table (CSV)
                </Button>
              </Box>

             <TableContainer component={Paper} sx={{
      flexGrow: 1,
      overflow: 'auto'
    }}>
                <Table stickyHeader size="small" sx={{
        '& .MuiTableCell-root': {
          fontSize: '0.75rem',
          padding: '4px 8px',
          whiteSpace: 'nowrap'
        },
        '& .MuiTableCell-head': {
          fontWeight: 'bold',
          padding: '6px 8px',
          backgroundColor: theme => theme.palette.mode === 'dark' ? '#333333' : '#f5f5f5'
        },
        '& .MuiTableRow-root:nth-of-type(odd)': {
          backgroundColor: theme => theme.palette.mode === 'dark' ? '#303030' : '#f9f9f9'
        },
        '& .MuiTableRow-root:hover': {
          backgroundColor: theme => theme.palette.mode === 'dark' ? '#404040' : '#e0e0e0'
        },
        '& .MuiTableFooter-root .MuiTableCell-root': {
          fontWeight: 'bold',
          borderTop: '2px solid',
          borderColor: 'divider'
        }
      }}>
                    <TableHead>
                        <TableRow>
                            <TableCell>Image Name</TableCell>
                            {folderData.columns.map((colName: string) => <TableCell key={colName}>
                                    {colName}
                                    {folderData.column_units && folderData.column_units[colName] && ` (${folderData.column_units[colName]})`}
                                </TableCell>)}
                        </TableRow>
                    </TableHead>
                    <TableBody>
                         {folderData.rows.map((row: FolderMeasurementRow) => <TableRow key={row.imageId}>
                                <TableCell>{row.imageName}</TableCell>
                                {folderData.columns.map((colName: string) => <TableCell key={`${row.imageId}-${colName}`}>
                                        {typeof row[colName] === 'number' ? (row[colName] as number).toFixed(2) : row[colName] ?? '--'} 
                                    </TableCell>)}
                            </TableRow>)}
                    </TableBody>
                    <TableFooter>
                        <TableRow>
                            <TableCell>Average</TableCell>
                            {folderData.columns.map((colName: string) => <TableCell key={`avg-${colName}`}>
                                    {folderData.summary[colName]?.mean !== undefined ? Number(folderData.summary[colName]?.mean).toFixed(2) : '--'}
                                </TableCell>)}
                        </TableRow>
                        <TableRow>
                            <TableCell>Std Dev</TableCell>
                            {folderData.columns.map((colName: string) => <TableCell key={`stddev-${colName}`}>
                                    {folderData.summary[colName]?.stdDev !== undefined ? Number(folderData.summary[colName]?.stdDev).toFixed(2) : '--'}
                                </TableCell>)}
                        </TableRow>
                        <TableRow>
                            <TableCell>N</TableCell>
                            {folderData.columns.map((colName: string) => <TableCell key={`count-${colName}`}>
                                    {folderData.summary[colName]?.count !== undefined ? folderData.summary[colName]?.count : '--'}
                                </TableCell>)}
                        </TableRow>
                    </TableFooter>
                </Table>
            </TableContainer>
            
            <Snackbar open={copySuccess} autoHideDuration={3000} onClose={() => setCopySuccess(false)} anchorOrigin={{
      vertical: 'bottom',
      horizontal: 'center'
    }}>
                <Alert severity="success" variant="filled" sx={{
        width: '100%'
      }} onClose={() => setCopySuccess(false)}>
                    Folder measurement data copied to clipboard!
                </Alert>
            </Snackbar>
        </Box>;
};
export default FolderMeasurementsTable;