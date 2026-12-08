package expo.modules.audio

import android.os.Looper
import androidx.media3.common.Player
import androidx.media3.common.MediaItem
import androidx.media3.exoplayer.ExoPlayer
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.*
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], manifest = Config.NONE)
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
class OrderedPlaylistTest {
  private fun source(id: String) = AudioSource("file:///$id.mp3", null)
  private fun item(source: AudioSource) = MediaItem.Builder().setUri(source.uri).setMediaId(source.uri!!).build()

  @Test
  fun reorderingKeepsLoadedItemsAndPositionAndNativeNextPreviousFollowTheOrder() {
    val player = spy(ExoPlayer.Builder(RuntimeEnvironment.getApplication()).setLooper(Looper.getMainLooper()).build())
    try {
      val queue = OrderedPlaylist(player)
      val original = listOf(source("a"), source("b"), source("c"), source("d"))
      queue.apply(original, 1, false, ::item)
      player.seekTo(1, 12000L)
      player.playWhenReady = true
      clearInvocations(player)
      queue.apply(listOf(original[3], original[1], original[0], original[2]), 1, true, ::item)
      assertEquals(1, queue.currentIndex)
      assertEquals(12000L, player.currentPosition)
      assertTrue(player.playWhenReady)
      assertEquals(listOf("d", "b", "a", "c").map { "file:///$it.mp3" }, queue.sources.map { it.uri })
      assertEquals("physical playlist stays in its original order", "file:///a.mp3", player.getMediaItemAt(0).mediaId)
      verify(player, never()).clearMediaItems()
      verify(player, never()).removeMediaItems(anyInt(), anyInt())
      verify(player, never()).addMediaItems(org.mockito.ArgumentMatchers.anyList())
      verify(player, never()).prepare()
      verify(player, never()).seekToDefaultPosition(anyInt())
      val timeline = player.currentTimeline
      assertEquals(0, timeline.getNextWindowIndex(1, Player.REPEAT_MODE_ALL, true))
      assertEquals(3, timeline.getPreviousWindowIndex(1, Player.REPEAT_MODE_ALL, true))
      player.seekToNextMediaItem()
      assertEquals(2, queue.currentIndex)
      player.seekToPreviousMediaItem()
      assertEquals(1, queue.currentIndex)
      player.seekTo(1, 12000L)
      queue.apply(original, 1, true, ::item)
      assertEquals(12000L, player.currentPosition)
      assertEquals(2, player.currentTimeline.getNextWindowIndex(1, Player.REPEAT_MODE_ALL, true))
    } finally { player.release() }
  }

  @Test
  fun membershipEditsRetainCurrentItemAndDuplicatesAndSelectionUsesLogicalIndices() {
    val player = ExoPlayer.Builder(RuntimeEnvironment.getApplication()).build()
    try {
      val queue = OrderedPlaylist(player)
      val a = source("a"); val b = source("b"); val c = source("c")
      queue.apply(listOf(a, b, a, c), 2, false, ::item)
      player.seekTo(2, 9000L)
      queue.apply(listOf(c, a, a, b), 1, true, ::item)
      assertEquals(2, queue.physicalIndex(1))
      assertEquals(9000L, player.currentPosition)
      queue.apply(listOf(a, source("new"), c), 0, true, ::item)
      assertEquals(0, queue.currentIndex)
      assertEquals(9000L, player.currentPosition)
      assertEquals(3, player.mediaItemCount)
      assertEquals(listOf(a.uri, "file:///new.mp3", c.uri), queue.sources.map { it.uri })
      queue.apply(queue.sources, 1, false, ::item)
      assertEquals("file:///new.mp3", player.currentMediaItem!!.mediaId)
      assertEquals(1, queue.currentIndex)
      assertEquals(0L, player.currentPosition)
      queue.clear()
      assertEquals(-1, queue.currentIndex)
      assertEquals(0, player.mediaItemCount)
    } finally { player.release() }
  }

  @Test
  fun invalidPreservationDoesNotMutatePlayback() {
    val player = ExoPlayer.Builder(RuntimeEnvironment.getApplication()).build()
    try {
      val queue = OrderedPlaylist(player)
      queue.apply(listOf(source("a"), source("b")), 0, false, ::item)
      try { queue.apply(listOf(source("b")), 0, true, ::item); fail("must reject a mismatched current song") } catch (_: IllegalArgumentException) {}
      assertEquals(2, player.mediaItemCount)
      assertEquals("file:///a.mp3", player.currentMediaItem!!.mediaId)
    } finally { player.release() }
  }
}
