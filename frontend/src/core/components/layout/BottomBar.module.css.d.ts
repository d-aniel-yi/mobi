declare namespace BottomBarModuleCssNamespace {
  export interface IBottomBarModuleCss {
    container: string;
    panel: string;
    panelContent: string;
    leftSection: string;
    dimensionsText: string;
    divider: string;
    buttonGroup: string;
    tabButton: string;
    tabButtonActive: string;
    spacer: string;
    toggleButton: string;
    contentContainer: string;
    resizeHandleHorizontal: string;
  }
}

declare const BottomBarModuleCssModule: BottomBarModuleCssNamespace.IBottomBarModuleCss;

export = BottomBarModuleCssModule; 