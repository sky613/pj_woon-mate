import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as Notifications from 'expo-notifications';
import * as Speech from 'expo-speech';
import { Platform } from 'react-native';

export type SoundKey = 'tick' | 'rep' | 'set' | 'countdown' | 'complete';

const soundSources: Record<SoundKey, number> = {
  tick: require('../../assets/audio/tick.wav'),
  rep: require('../../assets/audio/rep.wav'),
  set: require('../../assets/audio/set.wav'),
  countdown: require('../../assets/audio/countdown.wav'),
  complete: require('../../assets/audio/complete.wav'),
};

const keepAwakeTag = 'woonmate-workout';
const reminderChannel = 'workout_reminder';
const reminderMessages = [
  '오늘도 우리 같이 5분만 운동할까?',
  '운동할 준비 됐어. 언제든 시작하자!',
  '오늘 가볍게 움직여볼까?',
];

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

async function ignore(task: () => Promise<unknown> | unknown) {
  try {
    await task();
  } catch {
    // Feedback is best effort, as in the platform channel it replaces.
  }
}

export class WorkoutPlatform {
  private players: Partial<Record<SoundKey, AudioPlayer>> = {};
  private koreanVoice: string | null | undefined;

  constructor() {
    void ignore(() => setAudioModeAsync({ interruptionMode: 'mixWithOthers', shouldPlayInBackground: false }));
    void this.findVoice();
  }

  private async findVoice() {
    try {
      const voices = await Speech.getAvailableVoicesAsync();
      const voice = voices.find((item) => item.language.toLowerCase().startsWith('ko'));
      this.koreanVoice = voice?.identifier ?? null;
    } catch {
      this.koreanVoice = null;
    }
  }

  async wake(enabled: boolean) {
    await ignore(() => (enabled ? activateKeepAwakeAsync(keepAwakeTag) : deactivateKeepAwake(keepAwakeTag)));
  }

  async sound(key: SoundKey) {
    await ignore(async () => {
      const player = (this.players[key] ??= createAudioPlayer(soundSources[key]));
      player.volume = 0.65;
      await player.seekTo(0);
      player.play();
    });
  }

  async speak(text: string) {
    if (!this.koreanVoice) return;
    const voice = this.koreanVoice;
    await ignore(async () => {
      await Speech.stop();
      Speech.speak(text, { language: 'ko-KR', voice });
    });
  }

  async stopVoice() {
    await ignore(() => Speech.stop());
  }

  async haptic(medium: boolean) {
    await ignore(() =>
      medium ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium) : Haptics.selectionAsync(),
    );
  }

  /** daysMask bit 0 is Monday, matching the stored setting. */
  async scheduleReminder(enabled: boolean, timeMinutes: number, daysMask: number): Promise<boolean> {
    if (enabled && !(await this.notificationPermission())) return false;
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!enabled) return true;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(reminderChannel, {
        name: '운동 알림',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    for (let day = 0; day < 7; day++) {
      if ((daysMask & (1 << day)) === 0) continue;
      await Notifications.scheduleNotificationAsync({
        content: { title: '운메이트', body: reminderMessages[day % reminderMessages.length] },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
          channelId: reminderChannel,
          // Expo weekdays run from 1 (Sunday) to 7 (Saturday).
          weekday: ((day + 1) % 7) + 1,
          hour: Math.floor(timeMinutes / 60),
          minute: timeMinutes % 60,
        },
      });
    }
    return true;
  }

  private async notificationPermission() {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    return (await Notifications.requestPermissionsAsync()).granted;
  }
}
