import React from 'react';
import { Box } from '@mui/material';
import TopToolbar from './TopToolbar';

interface LoginHeaderProps {
  showThemeToggle?: boolean;
  showLogo?: boolean;
  showSettings?: boolean;
  showNotifications?: boolean;
  showUserMenu?: boolean;
  showMenuButtons?: boolean;
  showLogout?: boolean;
}

const LoginHeader: React.FC<LoginHeaderProps> = ({
  showThemeToggle = true,
  showLogo = true,
  showSettings = false,
  showNotifications = false,
  showUserMenu = false,
  showMenuButtons = false,
  showLogout = false,
}) => {
  return (
    <TopToolbar
      activeToolType="select"
      onToolChange={() => {}}
      isImageLoaded={false}
      showThemeToggle={showThemeToggle}
      showLogo={showLogo}
      showSettings={showSettings}
      showNotifications={showNotifications}
      showUserMenu={showUserMenu}
      showMenuButtons={showMenuButtons}
      showLogout={showLogout}
    />
  );
};

export default LoginHeader; 