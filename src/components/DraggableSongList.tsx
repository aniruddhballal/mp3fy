import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

export type DraggableSongRow = { uri: string; title: string; artist: string };

const ROW_HEIGHT = 68;
const EDGE_SIZE = 64;

function DragHandle({ index, title, hint, onStart, onMove, onEnd, onCancel, onMoveBy }: { index: number; title: string; hint: string; onStart: (index: number, pageY: number) => void; onMove: (dy: number, pageY: number) => void; onEnd: () => void; onCancel: () => void; onMoveBy: (from: number, to: number) => void }) {
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (event) => onStart(index, event.nativeEvent.pageY),
    onPanResponderMove: (_, gesture) => onMove(gesture.dy, gesture.moveY),
    onPanResponderRelease: onEnd,
    onPanResponderTerminate: onCancel,
    onPanResponderTerminationRequest: () => false,
  }), [index, onCancel, onEnd, onMove, onStart]);
  return <View {...responder.panHandlers} accessible accessibilityRole="adjustable" accessibilityLabel={`Reorder ${title}`} accessibilityHint={hint} accessibilityActions={[{ name: 'decrement', label: 'Move up' }, { name: 'increment', label: 'Move down' }]} onAccessibilityAction={(event) => onMoveBy(index, index + (event.nativeEvent.actionName === 'decrement' ? -1 : 1))} style={styles.dragHandle}><MaterialCommunityIcons name="drag-horizontal-variant" size={24} color="#333333" /></View>;
}

export function DraggableSongList({ rows, onMove, onRemove, removeFrom, dragHint, resetKey, onPressRow, renderLeading, header, footer, empty, style, contentContainerStyle }: { rows: DraggableSongRow[]; onMove: (from: number, to: number) => void; onRemove: (uri: string) => void; removeFrom: string; dragHint: string; resetKey?: string; onPressRow?: (index: number) => void; renderLeading?: (row: DraggableSongRow) => ReactNode; header?: ReactNode; footer?: ReactNode; empty?: ReactNode; style?: StyleProp<ViewStyle>; contentContainerStyle?: StyleProp<ViewStyle> }) {
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const dragRef = useRef<{ from: number; to: number; startOffset: number; dy: number } | null>(null);
  const dragOffset = useRef(new Animated.Value(0)).current;
  const listContainerRef = useRef<View>(null);
  const scrollRef = useRef<ScrollView>(null);
  const scrollOffset = useRef(0);
  const viewportHeight = useRef(0);
  const contentHeight = useRef(0);
  const listBounds = useRef({ top: 0, bottom: 0 });
  const pointerY = useRef(0);
  const autoScrollTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const updateDrag = useCallback((dy: number, pageY: number) => {
    const active = dragRef.current;
    if (!active) return;
    active.dy = dy;
    pointerY.current = pageY;
    const displacement = dy + scrollOffset.current - active.startOffset;
    dragOffset.setValue(displacement);
    const to = Math.max(0, Math.min(rows.length - 1, active.from + Math.round(displacement / ROW_HEIGHT)));
    if (to !== active.to) {
      active.to = to;
      setDrag({ from: active.from, to });
    }
  }, [dragOffset, rows.length]);

  const stopAutoScroll = useCallback(() => {
    if (autoScrollTimer.current) clearInterval(autoScrollTimer.current);
    autoScrollTimer.current = null;
  }, []);

  const startDrag = useCallback((index: number, pageY: number) => {
    stopAutoScroll();
    dragRef.current = { from: index, to: index, startOffset: scrollOffset.current, dy: 0 };
    pointerY.current = pageY;
    dragOffset.setValue(0);
    setDrag({ from: index, to: index });
    listContainerRef.current?.measureInWindow((_, y, __, height) => { listBounds.current = { top: y, bottom: y + height }; });
    autoScrollTimer.current = setInterval(() => {
      const active = dragRef.current;
      if (!active) return;
      const { top, bottom } = listBounds.current;
      if (bottom <= top) return;
      const direction = pointerY.current < top + EDGE_SIZE ? -1 : pointerY.current > bottom - EDGE_SIZE ? 1 : 0;
      if (!direction) return;
      const maxOffset = Math.max(0, contentHeight.current - viewportHeight.current);
      const nextOffset = Math.max(0, Math.min(maxOffset, scrollOffset.current + direction * 16));
      if (nextOffset === scrollOffset.current) return;
      scrollOffset.current = nextOffset;
      scrollRef.current?.scrollTo({ y: nextOffset, animated: false });
      updateDrag(active.dy, pointerY.current);
    }, 40);
  }, [dragOffset, stopAutoScroll, updateDrag]);

  const endDrag = useCallback(() => {
    const active = dragRef.current;
    dragRef.current = null;
    stopAutoScroll();
    dragOffset.setValue(0);
    setDrag(null);
    if (active && active.from !== active.to) onMove(active.from, active.to);
  }, [dragOffset, onMove, stopAutoScroll]);

  const cancelDrag = useCallback(() => {
    dragRef.current = null;
    stopAutoScroll();
    dragOffset.setValue(0);
    setDrag(null);
  }, [dragOffset, stopAutoScroll]);

  useEffect(() => () => stopAutoScroll(), [stopAutoScroll]);
  useEffect(() => { if (dragRef.current) cancelDrag(); }, [cancelDrag, resetKey, rows.length]);

  return <View ref={listContainerRef} onLayout={(event) => { viewportHeight.current = event.nativeEvent.layout.height; }} style={[styles.list, style]}><ScrollView ref={scrollRef} scrollEnabled={!drag} scrollEventThrottle={16} onScroll={(event) => { scrollOffset.current = event.nativeEvent.contentOffset.y; }} onContentSizeChange={(_, height) => { contentHeight.current = height; }} showsVerticalScrollIndicator={false} contentContainerStyle={[styles.listContent, contentContainerStyle]}>
    {header}
    {rows.length ? rows.map((item, index) => <Animated.View key={item.uri} style={[styles.queueRow, drag?.to === index && drag.from !== index && styles.dropTarget, drag?.from === index && { backgroundColor: '#FFFFFF', elevation: 8, zIndex: 10, transform: [{ translateY: dragOffset }] }]}>{renderLeading ? <View style={styles.artworkSlot}>{renderLeading(item)}</View> : <Text style={styles.rowNumber}>{index + 1}</Text>}{onPressRow ? <Pressable onPress={() => onPressRow(index)} style={styles.rowCopy}><Text numberOfLines={1} style={styles.rowTitle}>{item.title}</Text>{item.artist ? <Text numberOfLines={1} style={styles.artist}>{item.artist}</Text> : null}</Pressable> : <View style={styles.rowCopy}><Text numberOfLines={1} style={styles.rowTitle}>{item.title}</Text>{item.artist ? <Text numberOfLines={1} style={styles.artist}>{item.artist}</Text> : null}</View>}<Pressable accessibilityRole="button" accessibilityLabel={`Remove ${item.title} from ${removeFrom}`} onPress={() => onRemove(item.uri)} style={styles.removeButton}><MaterialCommunityIcons name="close" size={20} color="#555555" /></Pressable><DragHandle index={index} title={item.title} hint={dragHint} onStart={startDrag} onMove={updateDrag} onEnd={endDrag} onCancel={cancelDrag} onMoveBy={onMove} /></Animated.View>) : empty}
    {footer}
  </ScrollView></View>;
}

const styles = StyleSheet.create({
  list: { flex: 1, marginTop: 10 },
  listContent: { paddingBottom: 24 },
  queueRow: { alignItems: 'center', borderBottomColor: '#DDDDDD', borderBottomWidth: 1, flexDirection: 'row', height: ROW_HEIGHT },
  dropTarget: { borderTopColor: '#000000', borderTopWidth: 2 },
  rowNumber: { color: '#777777', fontSize: 11, width: 25 },
  artworkSlot: { height: 44, marginRight: 10, width: 44 },
  rowCopy: { flex: 1, minWidth: 0 },
  rowTitle: { color: '#000000', fontSize: 14, fontWeight: '600' },
  artist: { color: '#666666', fontSize: 12, marginTop: 4 },
  removeButton: { alignItems: 'center', height: 42, justifyContent: 'center', width: 38 },
  dragHandle: { alignItems: 'center', height: ROW_HEIGHT, justifyContent: 'center', width: 38 },
});
