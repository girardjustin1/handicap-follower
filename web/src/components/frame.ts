import { createContext } from 'react';

/**
 * True inside the desktop/Storybook PhoneFrame, which draws its own fake status
 * bar. Full-bleed screens (the splash) cover it and draw a light one; on a real
 * phone there is no fake bar to cover.
 */
export const InPhoneFrame = createContext(false);
