import React from 'react';
import { Typography, Button, Grid, Paper, Box } from '@mui/material';
import { Link } from 'react-router-dom';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import AnalyticsIcon from '@mui/icons-material/Analytics';
import ImageIcon from '@mui/icons-material/Image';
const HomePage: React.FC = () => {
  return <Box sx={{
    py: 4
  }}>
      <Typography variant="h3" component="h1" align="center" gutterBottom>
        Welcome to Mobi
      </Typography>
      <Typography variant="h6" align="center" color="textSecondary" paragraph>
        A modern, user-friendly web application for metrology and advanced image processing.
        Measure, analyze, and process images with precision and ease.
      </Typography>
      
      <Grid container spacing={4} sx={{
      mt: 4
    }}>
        <Grid item xs={12} md={4}>
          <Paper sx={{
          p: 3,
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center'
        }}>
            <CloudUploadIcon sx={{
            fontSize: 60,
            mb: 2,
            color: 'primary.main'
          }} />
            <Typography variant="h5" component="h2" gutterBottom>
              Upload Images
            </Typography>
            <Typography>
              Upload your images for measurement and analysis. Supports various image formats.
            </Typography>
            <Box sx={{
            mt: 'auto',
            pt: 2
          }}>
              <Button component={Link} to="/editor" variant="contained" color="primary" size="large" startIcon={<CloudUploadIcon />}>
                Start Upload
              </Button>
            </Box>
          </Paper>
        </Grid>
        
        <Grid item xs={12} md={4}>
          <Paper sx={{
          p: 3,
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center'
        }}>
            <ImageIcon sx={{
            fontSize: 60,
            mb: 2,
            color: 'primary.main'
          }} />
            <Typography variant="h5" component="h2" gutterBottom>
              Measure Features
            </Typography>
            <Typography>
              Take accurate measurements of features in your images. Calculate distances, angles, and areas.
            </Typography>
            <Box sx={{
            mt: 'auto',
            pt: 2
          }}>
              <Button component={Link} to="/editor" variant="contained" color="primary" size="large" startIcon={<ImageIcon />}>
                Start Measuring
              </Button>
            </Box>
          </Paper>
        </Grid>
        
        <Grid item xs={12} md={4}>
          <Paper sx={{
          p: 3,
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center'
        }}>
            <AnalyticsIcon sx={{
            fontSize: 60,
            mb: 2,
            color: 'primary.main'
          }} />
            <Typography variant="h5" component="h2" gutterBottom>
              Advanced Processing
            </Typography>
            <Typography>
              Apply advanced image processing techniques. Enhance, filter, and analyze your images.
            </Typography>
            <Box sx={{
            mt: 'auto',
            pt: 2
          }}>
              <Button component={Link} to="/editor" variant="contained" color="primary" size="large" startIcon={<AnalyticsIcon />}>
                Start Processing
              </Button>
            </Box>
          </Paper>
        </Grid>
      </Grid>
    </Box>;
};
export default HomePage;