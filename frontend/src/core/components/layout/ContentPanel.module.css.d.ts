declare namespace ContentPanelModuleCssNamespace {
  export interface IContentPanelModuleCss {
    contentPanel: string;
    collapsibleContent: string;
    expandedContent: string;
    tabContent: string;
    activeTab: string;
  }
}

declare const ContentPanelModuleCssModule: ContentPanelModuleCssNamespace.IContentPanelModuleCss;

export = ContentPanelModuleCssModule; 