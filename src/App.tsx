import { StatusBar } from 'expo-status-bar';
import { Component, useState, type ReactNode } from 'react';
import { AppState, BackHandler, Pressable, StyleSheet, Text, View, type NativeEventSubscription } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppFlags } from './app/flags';
import { cardPaper, forest, ink, leaf, line, mutedInk, paper, type } from './app/theme';
import { Button, Checkbox, DialogFrame, Loading, OverlayHost, Screen, SheetFrame, showDialog, toast } from './app/ui';
import { StopwatchClock } from './core/clock';
import { WorkoutPlatform } from './core/platform';
import { EntitlementStore, FakePurchaseRepository, StorePurchaseRepository, type StoreStatus } from './core/purchases';
import { CharacterPage } from './features/character/CharacterPage';
import { levelFor } from './features/character/progression';
import { HistoryPage, SessionDetails } from './features/history/HistoryPage';
import { HomePage } from './features/home/HomePage';
import { OnboardingPage } from './features/onboarding/OnboardingPage';
import { PremiumPage } from './features/premium/PremiumPage';
import { RoutineEditor, RoutineList } from './features/routine/RoutinePages';
import { PrivacyPage, SettingsPage } from './features/settings/SettingsPage';
import { WorkoutEngine } from './features/workout/engine';
import { compileRoutine, RoutineFormatError, type Routine } from './features/workout/routine';
import {
  WorkoutStore,
  type Character,
  type Profile,
  type Session,
  type Settings,
  type WorkoutSnapshot,
} from './features/workout/store';
import { WorkoutPage, type WorkoutExit } from './features/workout/WorkoutPage';

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AppHub />
      <OverlayHost />
    </SafeAreaProvider>
  );
}

interface Route {
  key: number;
  render: (close: (value?: any) => void) => ReactNode;
  resolve: (value: any) => void;
}

interface HubState {
  ready: boolean;
  error: boolean;
  profile: Profile | null;
  character: Character | null;
  settings: Settings | null;
  sessions: Session[];
  routines: Routine[];
  unlocked: Set<string>;
  goal: number;
  tab: number;
  hasPro: boolean;
  routes: Route[];
}

const tabs = [
  { title: '운메이트', label: '홈', icon: '⌂' },
  { title: '운동', label: '운동', icon: '🏋' },
  { title: '메이트', label: '메이트', icon: '🐾' },
  { title: '기록', label: '기록', icon: '🗓' },
];

class AppHub extends Component<object, HubState> {
  state: HubState = {
    ready: false,
    error: false,
    profile: null,
    character: null,
    settings: null,
    sessions: [],
    routines: [],
    unlocked: new Set(),
    goal: 3,
    tab: 0,
    hasPro: false,
    routes: [],
  };
  private readonly store = new WorkoutStore();
  private readonly platform = new WorkoutPlatform();
  private readonly flags = new AppFlags();
  private readonly entitlements = new EntitlementStore();
  private readonly fake = new FakePurchaseRepository(this.entitlements);
  private purchase: StorePurchaseRepository | null = null;
  private lastPurchaseStatus: StoreStatus | null = null;
  private working = false;
  private recoveryPrompt = false;
  private mounted = false;
  private nextRoute = 1;
  private cleanup: (() => void)[] = [];
  private appState: NativeEventSubscription | undefined;
  private back: NativeEventSubscription | undefined;

  componentDidMount() {
    this.mounted = true;
    this.cleanup.push(this.flags.subscribe(this.flagsChanged));
    this.appState = AppState.addEventListener('change', (status) => {
      if (status === 'active' && this.state.ready && !this.working) void this.refresh().catch(() => undefined);
    });
    this.back = BackHandler.addEventListener('hardwareBackPress', () => {
      const top = this.state.routes[this.state.routes.length - 1];
      if (!top) return false;
      this.closeRoute(top, undefined);
      return true;
    });
    void this.boot();
  }

  componentWillUnmount() {
    this.mounted = false;
    this.cleanup.forEach((stop) => stop());
    this.appState?.remove();
    this.back?.remove();
    this.purchase?.dispose();
  }

  private get pro() {
    return this.flags.proEnabled && this.state.hasPro;
  }
  private get name() {
    return this.state.character?.name ?? '메이트';
  }
  private get exp() {
    return this.state.character?.totalExperience ?? 0;
  }
  private get level() {
    return levelFor(this.exp);
  }

  private get storePurchase() {
    if (!this.purchase) {
      this.purchase = new StorePurchaseRepository(this.entitlements);
      this.cleanup.push(this.purchase.subscribe(this.purchaseChanged));
    }
    return this.purchase;
  }

  private flagsChanged = () => {
    if (this.flags.proEnabled) void this.storePurchase.refresh();
    this.purchaseChanged();
  };

  private purchaseChanged = () => {
    const status = this.purchase?.status ?? null;
    if (status === 'success' && status !== this.lastPurchaseStatus) {
      void this.store.event('purchase_completed').catch(() => undefined);
    }
    this.lastPurchaseStatus = status;
    void this.reloadAccess();
  };

  private async reloadAccess() {
    let pro = false;
    try {
      pro = this.flags.proEnabled && (await this.entitlements.hasPro());
    } catch {
      pro = false;
    }
    if (this.mounted) this.setState({ hasPro: pro });
  }

  private boot = async () => {
    try {
      await this.refresh();
      if (!this.mounted) return;
      if (this.flags.proEnabled) void this.storePurchase.refresh();
      const active = await this.store.active();
      if (active != null && this.mounted) void this.recover(active);
    } catch {
      if (this.mounted) this.setState({ error: true });
    }
  };

  private async refresh() {
    const profile = await this.store.profile();
    const settings = await this.store.settings();
    const character = await this.store.character();
    const sessions = await this.store.history();
    const routines = await this.store.routines();
    const unlocked = await this.store.unlocked();
    const goal = await this.store.goalFor(new Date());
    const hasPro = this.flags.proEnabled && (await this.entitlements.hasPro());
    if (!this.mounted) return;
    this.setState((state) => ({
      error: false,
      ready: true,
      profile,
      settings,
      character,
      sessions,
      routines,
      unlocked,
      goal,
      hasPro,
      tab: profile == null ? 0 : state.tab,
    }));
  }

  /* A minimal stack: each pushed page resolves with the value it closes with. */
  private push<T>(render: (close: (value?: T) => void) => ReactNode): Promise<T | undefined> {
    return new Promise((resolve) => {
      const route: Route = { key: this.nextRoute++, render, resolve };
      this.setState(({ routes }) => ({ routes: [...routes, route] }));
    });
  }

  private closeRoute(route: Route, value: unknown) {
    this.setState(({ routes }) => ({ routes: routes.filter((item) => item.key !== route.key) }));
    route.resolve(value);
  }

  private popAll() {
    const routes = this.state.routes;
    this.setState({ routes: [] });
    routes.forEach((route) => route.resolve(undefined));
  }

  private onboard = async (goal: string, weekly: number, name: string, reminders: boolean) => {
    await this.store.onboard(goal, weekly, name);
    if (reminders) {
      try {
        if (await this.platform.scheduleReminder(true, 1140, 127)) {
          await this.store.updateSetting('notificationEnabled', 1);
        } else {
          toast('설정에서 알림을 켤 수 있어요.');
        }
      } catch {
        toast('설정에서 알림을 다시 설정할 수 있어요.');
      }
    }
    await this.refresh();
  };

  private async safety() {
    const settings = this.state.settings;
    if (settings?.safetyNoticeDismissed === 1) return true;
    const answer = await showDialog<{ skip: boolean }>((close) => <SafetyDialog close={close} />);
    if (answer && answer.skip) {
      await this.store.updateSetting('safetyNoticeDismissed', 1);
      if (this.state.settings) this.setState({ settings: { ...this.state.settings, safetyNoticeDismissed: 1 } });
    }
    return answer != null;
  }

  private start = async (routine: Routine, snapshot: WorkoutSnapshot | null = null) => {
    if (this.working || !this.mounted) return;
    this.working = true;
    try {
      let fits = false;
      try {
        fits = compileRoutine(routine).fitsLimit;
      } catch (error) {
        if (!(error instanceof RoutineFormatError)) throw error;
      }
      if (!fits) {
        toast('운동은 최대 120분까지 설정할 수 있어요.');
        return;
      }
      if (snapshot == null && !(await this.safety())) return;
      let resume = snapshot;
      while (this.mounted) {
        const settings = this.state.settings ?? (await this.store.settings());
        const location = await this.push<WorkoutExit>((close) => (
          <WorkoutPage
            store={this.store}
            platform={this.platform}
            routine={routine}
            settings={settings}
            level={this.level}
            snapshot={resume}
            accelerated={this.flags.accelerated}
            close={close}
          />
        ));
        resume = null;
        await this.refresh();
        if (!this.mounted) return;
        if (location === 'again' && (await this.safety())) continue;
        if (location != null) {
          this.setState({ tab: location === 'history' ? 3 : 0 });
          this.popAll();
        }
        break;
      }
    } catch {
      toast('운동을 열지 못했어요. 다시 시도해 주세요.');
    } finally {
      this.working = false;
    }
  };

  private async recover(snapshot: WorkoutSnapshot) {
    if (!this.mounted || this.recoveryPrompt || this.working) return;
    this.recoveryPrompt = true;
    try {
      const choice = await showDialog<'resume' | 'record' | 'discard'>(
        (close) => (
          <SheetFrame>
            <Text style={type.title}>진행 중이던 운동이 있어요</Text>
            <Text style={type.body}>{snapshot.routine.name}</Text>
            {snapshot.canResume ? <Button label="이어서 하기" onPress={() => close('resume')} /> : null}
            <Button variant="outlined" label="여기까지 기록" onPress={() => close('record')} />
            <Button variant="text" label="버리기" onPress={() => close('discard')} />
          </SheetFrame>
        ),
        { sheet: true, dismissible: false },
      );
      if (!this.mounted) return;
      if (choice === 'resume') {
        this.recoveryPrompt = false;
        await this.start(snapshot.routine, snapshot);
      } else if (choice === 'record') {
        const engine = new WorkoutEngine(snapshot.routine, new StopwatchClock());
        try {
          engine.start(snapshot.checkpoint, false);
          await this.store.finish(snapshot.sessionId, snapshot.routine, snapshot.startedAt, engine.summary(), false);
        } finally {
          engine.dispose();
        }
        await this.refresh();
        if (this.mounted) this.setState({ tab: 3 });
      } else if (choice === 'discard') {
        await this.store.discardWithEvent(snapshot.sessionId, snapshot.routine);
      }
    } catch {
      toast('진행 중이던 운동을 처리하지 못했어요. 앱을 다시 열어 주세요.');
    } finally {
      this.recoveryPrompt = false;
    }
  }

  private edit = async (routine: Routine | null = null) => {
    await this.push<void>((close) => (
      <RoutineEditor
        initial={routine}
        proEnabled={this.flags.proEnabled}
        start={(value) => this.start(value)}
        save={(value) => this.store.saveRoutine(value, this.pro)}
        close={close}
      />
    ));
    await this.refresh().catch(() => undefined);
  };

  private remove = async (routine: Routine) => {
    try {
      await this.store.deleteRoutine(routine.id!);
      await this.refresh();
    } catch {
      toast('루틴을 삭제하지 못했어요.');
    }
  };

  private openSettings = async () => {
    const { settings, profile } = this.state;
    if (!settings || !profile) return;
    await this.push<void>((close) => (
      <SettingsPage
        store={this.store}
        platform={this.platform}
        flags={this.flags}
        fakePurchase={this.fake}
        initial={settings}
        goal={profile.weeklyGoal}
        name={this.name}
        close={close}
        openPrivacy={() => void this.push<void>((back) => <PrivacyPage close={back} />)}
      />
    ));
    await this.refresh().catch(() => undefined);
  };

  private openPro = async () => {
    if (!this.flags.proEnabled) return;
    await this.push<void>((close) => (
      <PremiumPage repository={this.storePurchase} store={this.store} isPro={this.pro} close={close} />
    ));
    await this.reloadAccess();
  };

  private openSession = (session: Session) => {
    void this.push<void>((close) => <SessionDetails store={this.store} session={session} close={close} />);
  };

  render() {
    const { error, ready, profile, routes } = this.state;
    let base: ReactNode;
    if (error) {
      base = (
        <View style={styles.center}>
          <Button label="운메이트 다시 불러오기" onPress={() => void this.boot()} />
        </View>
      );
    } else if (!ready) {
      base = <Loading />;
    } else if (profile == null) {
      base = <OnboardingPage finish={this.onboard} />;
    } else {
      base = this.shell(profile);
    }
    return (
      <View style={styles.root}>
        {base}
        {routes.map((route, index) => (
          <View
            key={route.key}
            style={StyleSheet.absoluteFill}
            pointerEvents={index === routes.length - 1 ? 'auto' : 'none'}
            importantForAccessibility={index === routes.length - 1 ? 'auto' : 'no-hide-descendants'}
          >
            {route.render((value) => this.closeRoute(route, value))}
          </View>
        ))}
      </View>
    );
  }

  private shell(profile: Profile) {
    const { tab, sessions, routines, unlocked, goal } = this.state;
    const pages = [
      <HomePage
        key="home"
        name={this.name}
        level={this.level}
        goalType={profile.goalType}
        goal={goal}
        sessions={sessions}
        openEditor={() => void this.edit()}
        start={(routine) => void this.start(routine)}
      />,
      <RoutineList
        key="routines"
        routines={routines}
        start={(routine) => this.start(routine)}
        edit={(routine) => void this.edit(routine)}
        remove={this.remove}
      />,
      <CharacterPage
        key="character"
        name={this.name}
        exp={this.exp}
        sessions={sessions}
        unlocked={unlocked}
        interacted={() => void this.store.event('character_interacted').catch(() => undefined)}
      />,
      <HistoryPage key="history" sessions={sessions} goal={goal} openSession={this.openSession} />,
    ];
    return (
      <Screen
        title={tabs[tab].title}
        bottomInset={false}
        actions={
          tab === 0 ? (
            <>
              {this.flags.proEnabled ? <Button variant="text" label="PRO" onPress={() => void this.openPro()} /> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="설정"
                onPress={() => void this.openSettings()}
                style={styles.iconButton}
              >
                <Text style={styles.settingsIcon}>⚙</Text>
              </Pressable>
            </>
          ) : undefined
        }
      >
        <View style={styles.flex}>{pages[tab]}</View>
        <TabBar tab={tab} select={(index) => this.setState({ tab: index })} />
      </Screen>
    );
  }
}

function TabBar({ tab, select }: { tab: number; select: (index: number) => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View accessibilityRole="tablist" style={[styles.tabBar, { paddingBottom: insets.bottom }]}>
      {tabs.map((item, index) => {
        const selected = index === tab;
        return (
          <Pressable
            key={item.label}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={item.label}
            onPress={() => select(index)}
            style={styles.tab}
          >
            <View style={[styles.indicator, selected && { backgroundColor: leaf }]}>
              <Text style={[styles.tabIcon, { color: selected ? forest : mutedInk }]}>{item.icon}</Text>
            </View>
            <Text style={[type.small, { color: selected ? ink : mutedInk, fontWeight: selected ? '700' : '400' }]}>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function SafetyDialog({ close }: { close: (value?: { skip: boolean }) => void }) {
  const [skip, setSkip] = useState(false);
  return (
    <DialogFrame
      title="운동 전 안내"
      actions={
        <>
          <Button variant="text" label="취소" onPress={() => close()} />
          <Button label="운동 시작" onPress={() => close({ skip })} />
        </>
      }
    >
      <Text style={type.body}>통증이나 어지럼증이 느껴지면 바로 멈추세요</Text>
      <Checkbox label="다시 보지 않기" value={skip} onChange={setSkip} />
    </DialogFrame>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: paper },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: paper },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  settingsIcon: { fontSize: 22, color: ink },
  tabBar: { flexDirection: 'row', backgroundColor: cardPaper, borderTopWidth: 1, borderTopColor: line },
  tab: { flex: 1, alignItems: 'center', paddingTop: 8, paddingBottom: 8, gap: 3, minHeight: 64 },
  indicator: { width: 56, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  tabIcon: { fontSize: 17 },
});
