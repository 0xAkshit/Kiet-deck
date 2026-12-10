import { useWindowDimensions } from 'react-native';

export interface ResponsiveMetrics {
  width: number;
  height: number;
  isNarrow: boolean;
  isMedium: boolean;
  isExpanded: boolean;
  isLandscape: boolean;
  gridCols: 1 | 2 | 3;
  calendarCols: number;
  gutter: number;
  cardPadding: number;
  maxWidth: number;
  ringSize: number;
}

export function useResponsive(): ResponsiveMetrics {
  const { width, height } = useWindowDimensions();

  const isNarrow = width < 375;
  const isMedium = width >= 600;
  const isExpanded = width >= 900;
  const isLandscape = width > height;

  const gridCols: 1 | 2 | 3 = width >= 960 ? 3 : width >= 600 ? 2 : 1;
  const calendarCols = width >= 760 ? 7 : width >= 500 ? 5 : 4;
  const gutter = isExpanded ? 24 : isMedium ? 20 : isNarrow ? 12 : 16;
  const cardPadding = isNarrow ? 14 : 18;
  const ringSize = isExpanded ? 114 : isNarrow ? 88 : 102;

  return {
    width,
    height,
    isNarrow,
    isMedium,
    isExpanded,
    isLandscape,
    gridCols,
    calendarCols,
    gutter,
    cardPadding,
    maxWidth: 1180,
    ringSize,
  };
}
