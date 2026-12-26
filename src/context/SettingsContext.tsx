import React, { createContext, useContext, useState, useEffect } from "react";
import axios from "axios";
import { io } from "socket.io-client";

export const SettingsContext = createContext<any>(null);

export const SettingsProvider = ({ children }: { children: React.ReactNode }) => {
  const [panelName, setPanelName] = useState<string>("Nova Panel");
  const [panelLogo, setPanelLogo] = useState<string>("");
  const [panelBackgroundImage, setPanelBackgroundImage] = useState<string>("");
  const [panelBackgroundBlur, setPanelBackgroundBlur] = useState<number>(10);
  const [themePrimaryColor, setThemePrimaryColor] = useState<string>("");
  const [themeTextColor, setThemeTextColor] = useState<string>("");
  const [themeBgColor, setThemeBgColor] = useState<string>("");
  const [enablePlayit, setEnablePlayit] = useState<boolean>(false);
  const [enableTutorial, setEnableTutorial] = useState<boolean>(true);
  const [enableLoginAnimation, setEnableLoginAnimation] = useState<boolean>(true);
  const [enableRegistration, setEnableRegistration] = useState<boolean>(true);
  const [theme, setTheme] = useState<string>("dark");
  const [enableGoogleLogin, setEnableGoogleLogin] = useState<boolean>(false);
  const [googleClientId, setGoogleClientId] = useState<string>("");
  const [firebaseApiKey, setFirebaseApiKey] = useState<string>("");
  const [firebaseAuthDomain, setFirebaseAuthDomain] = useState<string>("");
  const [firebaseProjectId, setFirebaseProjectId] = useState<string>("");
  const [firebaseStorageBucket, setFirebaseStorageBucket] = useState<string>("");
  const [firebaseMessagingSenderId, setFirebaseMessagingSenderId] = useState<string>("");
  const [firebaseAppId, setFirebaseAppId] = useState<string>("");
  const [addons, setAddons] = useState<any>({});

  const fetchSettings = async () => {
    try {
      const res = await axios.get("/api/settings");
      if (res.data.panelName) setPanelName(res.data.panelName);
      if (res.data.panelLogo !== undefined) setPanelLogo(res.data.panelLogo);
      if (res.data.panelBackgroundImage !== undefined) setPanelBackgroundImage(res.data.panelBackgroundImage);
      if (res.data.panelBackgroundBlur !== undefined) setPanelBackgroundBlur(res.data.panelBackgroundBlur);
      if (res.data.themePrimaryColor !== undefined) setThemePrimaryColor(res.data.themePrimaryColor);
      if (res.data.themeTextColor !== undefined) setThemeTextColor(res.data.themeTextColor);
      if (res.data.themeBgColor !== undefined) setThemeBgColor(res.data.themeBgColor);
      if (res.data.enablePlayit !== undefined) setEnablePlayit(res.data.enablePlayit);
      if (res.data.enableTutorial !== undefined) setEnableTutorial(res.data.enableTutorial);
      if (res.data.enableLoginAnimation !== undefined) setEnableLoginAnimation(res.data.enableLoginAnimation);
      if (res.data.enableRegistration !== undefined) setEnableRegistration(res.data.enableRegistration);
      if (res.data.enableGoogleLogin !== undefined) setEnableGoogleLogin(res.data.enableGoogleLogin);
      if (res.data.googleClientId !== undefined) setGoogleClientId(res.data.googleClientId);
      if (res.data.firebaseApiKey !== undefined) setFirebaseApiKey(res.data.firebaseApiKey);
      if (res.data.firebaseAuthDomain !== undefined) setFirebaseAuthDomain(res.data.firebaseAuthDomain);
      if (res.data.firebaseProjectId !== undefined) setFirebaseProjectId(res.data.firebaseProjectId);
      if (res.data.firebaseStorageBucket !== undefined) setFirebaseStorageBucket(res.data.firebaseStorageBucket);
      if (res.data.firebaseMessagingSenderId !== undefined) setFirebaseMessagingSenderId(res.data.firebaseMessagingSenderId);
      if (res.data.firebaseAppId !== undefined) setFirebaseAppId(res.data.firebaseAppId);
      if (res.data.addons !== undefined) setAddons(res.data.addons);
      if (res.data.theme !== undefined) {
        setTheme(res.data.theme);
        document.documentElement.setAttribute("data-theme", "dark");
      } else {
        document.documentElement.setAttribute("data-theme", "dark");
      }
    } catch (e) {}
  };

  useEffect(() => {
    fetchSettings();
    const token = localStorage.getItem("token");
    if (!token) return;
    const socket = io({ auth: { token } });
    socket.on("settings_updated", () => {
      fetchSettings();
    });
    return () => {
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    if (panelName) {
      document.title = panelName;
    }
  }, [panelName]);

  useEffect(() => {
    let link = document.querySelector("link[rel~='icon']") as HTMLLinkElement;
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    
    if (panelLogo) {
      if (panelLogo.startsWith('data:')) {
         link.href = panelLogo;
      } else {
         try {
           const url = new URL(panelLogo, window.location.origin);
           url.searchParams.set('v', Date.now().toString());
           link.href = url.toString();
         } catch(e) {
           link.href = panelLogo;
         }
      }
    } else {
      // Default fallback if no custom logo is set
      link.href = "data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><rect width=%22100%22 height=%22100%22 rx=%2222%22 fill=%22%230c0c0f%22 stroke=%22%23ffffff%22 stroke-opacity=%220.2%22 stroke-width=%224%22/><text x=%2250%22 y=%2263%22 font-size=%2236%22 text-anchor=%22middle%22 fill=%22%23f4f4f5%22 font-family=%22sans-serif%22 font-weight=%22bold%22>N</text></svg>";
    }
  }, [panelLogo]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", "dark");
    
    // Inject dynamic theme colors
    const styleId = "nova-dynamic-theme";
    let styleEl = document.getElementById(styleId) as HTMLStyleElement;
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    
    const isThemeAddonEnabled = addons?.theme?.enabled !== false;

    let css = ":root {\n";
    if (isThemeAddonEnabled && themePrimaryColor) {
      css += `  --color-indigo-400: ${themePrimaryColor};\n`;
      css += `  --color-indigo-500: ${themePrimaryColor};\n`;
      css += `  --color-indigo-600: ${themePrimaryColor};\n`;
    }
    if (isThemeAddonEnabled && themeBgColor) {
      css += `  --bg-background: ${themeBgColor};\n`;
      css += `  --color-background: ${themeBgColor};\n`;
      css += `  --bg-card: ${themeBgColor};\n`;
      css += `  --color-card: ${themeBgColor};\n`;
    }
    if (isThemeAddonEnabled && themeTextColor) {
      css += `  --text-foreground: ${themeTextColor};\n`;
      css += `  --color-foreground: ${themeTextColor};\n`;
    }
    css += "}\n";
    styleEl.textContent = css;
    
  }, [theme, themePrimaryColor, themeBgColor, themeTextColor, addons]);

  return (
    <SettingsContext.Provider value={{ 
      panelName, setPanelName, 
      panelLogo, setPanelLogo, 
      panelBackgroundImage, setPanelBackgroundImage, 
      panelBackgroundBlur, setPanelBackgroundBlur,
       themePrimaryColor, setThemePrimaryColor,
       themeTextColor, setThemeTextColor,
       themeBgColor, setThemeBgColor, 
      enablePlayit, setEnablePlayit, 
      enableTutorial, setEnableTutorial,
      enableLoginAnimation, setEnableLoginAnimation,
      enableRegistration, setEnableRegistration,
      theme, setTheme,
      enableGoogleLogin, setEnableGoogleLogin,
      googleClientId, setGoogleClientId,
      firebaseApiKey, setFirebaseApiKey,
      firebaseAuthDomain, setFirebaseAuthDomain,
      firebaseProjectId, setFirebaseProjectId,
      firebaseStorageBucket, setFirebaseStorageBucket,
      firebaseMessagingSenderId, setFirebaseMessagingSenderId,
      firebaseAppId, setFirebaseAppId,
      addons, setAddons,
      fetchSettings 
    }}>
      {children}
    </SettingsContext.Provider>
  );
};

export const useSettings = () => useContext(SettingsContext);
