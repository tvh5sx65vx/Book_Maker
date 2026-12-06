import { useLayoutEffect, useMemo, useRef } from "react";
import { Image, PanResponder, View } from "react-native";
import Svg, { Circle, Path, Polygon } from "react-native-svg";
import { moveCorner } from "../lib/corners";
import type { PageCorners } from "../types";
import { colors } from "../ui/theme";

const points: (keyof PageCorners)[] = ["topLeft", "topRight", "bottomRight", "bottomLeft"];

export function CornerCropper({
  uri,
  corners,
  onChange,
  width,
  height,
}: {
  uri: string;
  corners: PageCorners;
  onChange: (corners: PageCorners) => void;
  width: number;
  height: number;
}) {
  const cropPoints = points.map((name) => `${corners[name].x * width},${corners[name].y * height}`).join(" ");
  const outsidePath = `M0 0H${width}V${height}H0Z M${cropPoints.replaceAll(" ", "L")}Z`;

  return (
    <View style={{ width, height, alignSelf: "center", overflow: "hidden", backgroundColor: "#111915" }}>
      <Image source={{ uri }} resizeMode="stretch" style={{ width, height, position: "absolute" }} />
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <Path d={outsidePath} fill="#07110D" fillOpacity={0.57} fillRule="evenodd" />
        <Polygon points={cropPoints} fill="none" stroke={colors.leaf} strokeWidth={2} />
        {points.map((name) => <Circle
          key={name}
          cx={corners[name].x * width}
          cy={corners[name].y * height}
          r={5}
          fill="#FFFFFF"
          stroke={colors.forestLight}
          strokeWidth={2}
        />)}
      </Svg>
      {points.map((name) => <CornerHandle
        key={name}
        name={name}
        corners={corners}
        onChange={onChange}
        width={width}
        height={height}
      />)}
    </View>
  );
}

function CornerHandle({
  name,
  corners,
  onChange,
  width,
  height,
}: {
  name: keyof PageCorners;
  corners: PageCorners;
  onChange: (corners: PageCorners) => void;
  width: number;
  height: number;
}) {
  const gesture = useRef({
    corners,
    dragCorners: corners,
    onChange,
    start: corners[name],
  });
  useLayoutEffect(() => {
    gesture.current.corners = corners;
    gesture.current.onChange = onChange;
  }, [corners, onChange]);

  const pan = useMemo(() => {
    // Keep the responder stable while callbacks read crop geometry between renders.
    // eslint-disable-next-line react-hooks/refs
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        const current = gesture.current;
        current.dragCorners = current.corners;
        current.start = current.corners[name];
      },
      onPanResponderMove: (_, gestureState) => {
        const current = gesture.current;
        current.onChange(moveCorner(current.dragCorners, name, {
          x: current.start.x + gestureState.dx / width,
          y: current.start.y + gestureState.dy / height,
        }));
      },
    });
  }, [height, name, width]);
  return <View
    {...pan.panHandlers}
    accessibilityLabel={`Move ${name.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)} crop corner`}
    style={{
      position: "absolute",
      left: corners[name].x * width - 18,
      top: corners[name].y * height - 18,
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: "#FFFFFF22",
      borderColor: "#FFFFFFBB",
      borderWidth: 1,
    }}
  />;
}
