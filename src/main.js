import * as THREE from 'three';
import { GraphicsEngine } from './engine/GraphicsEngine.js';
import { ColliderSystem } from './engine/ColliderSystem.js';
import { InteractionSystem } from './engine/InteractionSystem.js';
import { ProceduralTextures } from './textures/ProceduralTextures.js';
import { LabProps } from './world/LabProps.js';
import { LabEnvironment } from './world/LabEnvironment.js';
import { LabLayout } from './world/LabLayout.js';
import { FirstPersonController } from './player/FirstPersonController.js';
import { ProceduralAudio } from './audio/ProceduralAudio.js';
import { HUDManager } from './ui/HUDManager.js';
import { MissingKeycardPuzzle } from './puzzle/MissingKeycardPuzzle.js';
import { RestorePowerPuzzle } from './puzzle/RestorePowerPuzzle.js';
import { DecodeSignalPuzzle } from './puzzle/DecodeSignalPuzzle.js';
import { EmergencyEscapePuzzle } from './puzzle/EmergencyEscapePuzzle.js';
import { FinalClearancePuzzle } from './puzzle/FinalClearancePuzzle.js';
import { CharacterManager } from './characters/CharacterManager.js';
import { NPCManager } from './characters/NPCManager.js';

const ENDING_DURATION_SEC = 20.6; // 11.4s captions/glide + 9.2s championship title showcase -> Victory

/**
 * Entry point & main simulation loop for "The Last Signal".
 *
 * Coordinates all game states:
 * - 'start'   : Atmospheric live 3D camera orbit inside the Main Laboratory behind the title screen
 * - 'playing' : Active first-person Pointer Lock exploration, raycast interaction, Puzzles 1-4
 * - 'panel'   : Interactive Control Room Electrical Breaker Panel UI (cursor unlocked cleanly)
 * - 'terminal': Interactive Main Command Signal Decoder Terminal UI (cursor unlocked cleanly)
 * - 'override': Interactive Emergency Escape Override Terminal UI (cursor unlocked cleanly)
 * - 'journal' : Interactive Field Journal clue archive UI (cursor unlocked cleanly)
 * - 'paused'  : Simulation suspended with mouse sensitivity & audio controls
 * - 'ending'  : Real-time 3D cinematic escape camera glide, audio fade, & mystery reveal
 * - 'victory' : Completion screen with run statistics & replay options
 */
class LastSignalGame {
  constructor() {
    const container = document.getElementById('game-container');

    this.graphics = new GraphicsEngine(container);
    this.colliders = new ColliderSystem();

    const maxAniso = this.graphics.renderer.capabilities.getMaxAnisotropy();
    this.textures = new ProceduralTextures(Math.min(8, maxAniso));

    this.props = new LabProps(this.textures);
    this.environment = new LabEnvironment(this.graphics.scene, this.textures, this.colliders);
    this.environment.build();

    this.layout = new LabLayout(this.graphics.scene, this.props, this.colliders);
    this.layout.build();

    this.characters = new CharacterManager(this.graphics.scene);

    this.player = new FirstPersonController(
      this.graphics.camera,
      this.graphics.scene,
      this.graphics.renderer.domElement,
      this.colliders
    );
    this.player.setFlashlightTextures(
      this.textures.getFlashlightBeamTexture(),
      this.textures.getLightShaftTexture()
    );

    this.interaction = new InteractionSystem(this.graphics.camera, this.graphics.scene);
    this.audio = new ProceduralAudio();
    this.audio.preload();
    this.hud = new HUDManager();

    this.puzzle = new MissingKeycardPuzzle({
      interaction: this.interaction,
      colliders: this.colliders,
      audio: this.audio,
      hud: this.hud,
      objects: this.layout.puzzleObjects,
      onWrongAttempt: () => {
        this.wrongAttempts += 1;
      },
    });

    this.powerPuzzle = new RestorePowerPuzzle({
      scene: this.graphics.scene,
      interaction: this.interaction,
      environment: this.environment,
      props: this.props,
      textures: this.textures,
      audio: this.audio,
      hud: this.hud,
      keycardPuzzle: this.puzzle,
      objects: this.layout.puzzleObjects,
      onOpenPanel: () => this.openPowerPanel(),
      onWrongAttempt: () => {
        this.wrongAttempts += 1;
      },
    });

    this.decodePuzzle = new DecodeSignalPuzzle({
      scene: this.graphics.scene,
      interaction: this.interaction,
      textures: this.textures,
      audio: this.audio,
      hud: this.hud,
      powerPuzzle: this.powerPuzzle,
      objects: this.layout.puzzleObjects,
      onOpenTerminal: () => this.openDecoderTerminal(),
      onWrongAttempt: () => {
        this.wrongAttempts += 1;
      },
    });

    this.escapePuzzle = new EmergencyEscapePuzzle({
      scene: this.graphics.scene,
      interaction: this.interaction,
      colliders: this.colliders,
      environment: this.environment,
      textures: this.textures,
      audio: this.audio,
      hud: this.hud,
      keycardPuzzle: this.puzzle,
      powerPuzzle: this.powerPuzzle,
      decodePuzzle: this.decodePuzzle,
      objects: this.layout.puzzleObjects,
      onOpenOverride: () => this.openEscapeOverride(),
      onAuthorized: () => this.closeModalToGame('override'),
      onTriggerEnding: () => this.triggerCinematicEnding(),
      onWrongAttempt: () => {
        this.wrongAttempts += 1;
      },
    });

    this.finalPuzzle = new FinalClearancePuzzle({
      interaction: this.interaction,
      audio: this.audio,
      hud: this.hud,
      textures: this.textures,
      keycardPuzzle: this.puzzle,
      decodePuzzle: this.decodePuzzle,
      escapePuzzle: this.escapePuzzle,
      objects: this.layout.puzzleObjects,
    });

    this.npcs = new NPCManager({
      scene: this.graphics.scene,
      interaction: this.interaction,
      hud: this.hud,
      audio: this.audio,
    });

    this.state = 'start';
    this._journalReturnState = 'playing';
    this.activePlaySeconds = 0;
    this.hintsUsed = 0;
    this.wrongAttempts = 0;

    // Cinematic ending interpolation state
    this._endingElapsed = 0;
    this._endingStartMs = 0;
    this._endingTitleAudioTriggered = false;
    this._endingSafetyTimer = null;
    this._endingStartPos = new THREE.Vector3();
    this._endingStartQuat = new THREE.Quaternion();
    this._endingTargetPos = new THREE.Vector3(0, 2.05, -40.5);
    this._endingCamPos = new THREE.Vector3();
    this._endingLookTarget = new THREE.Vector3();
    this._endingLookMatrix = new THREE.Matrix4();
    this._endingTargetQuat = new THREE.Quaternion();
    this._endingEscapeStartX = 0;
    this._endingEscapeStartZ = -25.7;
    this._handPosTemp = new THREE.Vector3();
    this._charFwdTemp = new THREE.Vector3();
    this._modalDelayTimer = null;
    this._interiorAtmosphereColor = new THREE.Color(0x100d11);
    this._forestAtmosphereColor = new THREE.Color(0x0c1628);

    // Subtle cool moonlit rim spotlight that tracks Louise during third-person ending chase
    this._endingFollowLight = new THREE.SpotLight(0xbad6fc, 0, 28, Math.PI / 3.2, 0.72, 1.15);
    this.graphics.scene.add(this._endingFollowLight, this._endingFollowLight.target);

    this.clock = new THREE.Clock();
    this.elapsedTime = 0;

    this._wireEvents();
    this.hud.setGameState('start');
    this.hud.setFlashlightState(this.player.flashlightOn);
    this.hud.setCameraModeStatus(this.player.cameraMode);

    // Load Louise first without bandwidth/CPU contention, then sequentially stream the 8 Mixamo NPCs
    this.characters.loadLouise((status) => this.hud.setCharacterStatus(status)).then(() => {
      this.npcs.loadConfiguredNPCs();
    });

    this._animate = this.loop.bind(this);
    requestAnimationFrame(this._animate);
  }

  _wireEvents() {
    // Unlock menu audio cleanly on the first user gesture anywhere on the page
    const unlockMenuAudio = () => {
      this.audio.init();
      const audioMode =
        this.state === 'start'
          ? 'menu'
          : this.state === 'paused'
            ? 'paused'
            : this.state === 'ending'
              ? 'ending'
              : this.state === 'victory'
                ? 'victory'
                : 'playing';
      this.audio.setMode(audioMode);
      window.removeEventListener('pointerdown', unlockMenuAudio);
      window.removeEventListener('keydown', unlockMenuAudio);
    };
    window.addEventListener('pointerdown', unlockMenuAudio);
    window.addEventListener('keydown', unlockMenuAudio);

    this.hud.bindActions({
      onStart: () => {
        this.startGame();
        this.audio.playButtonClick();
      },
      onResume: () => {
        this.resumeGame();
        this.audio.playButtonClick();
      },
      onResetPosition: () => {
        this.player.resetToSpawn();
        this.resumeGame();
        this.audio.playButtonClick();
      },
      onQuit: () => {
        this.returnToTitle();
        this.audio.playButtonClick();
      },
      onSensitivityChange: (val) => this.player.setSensitivity(val),
      onMasterVolumeChange: (val) => {
        this.audio.init();
        this.audio.setMasterVolume(val);
      },
      onMusicVolumeChange: (val) => {
        this.audio.init();
        this.audio.setMusicVolume(val);
      },
      onSfxVolumeChange: (val) => {
        this.audio.init();
        this.audio.setSfxVolume(val);
      },
      onAmbienceVolumeChange: (val) => {
        this.audio.init();
        this.audio.setAmbienceVolume(val);
      },
      onMuteToggle: () => {
        this.audio.init();
        const muted = this.audio.toggleMute();
        this.hud.setMutedState(muted);
        if (!muted) this.audio.playButtonClick();
      },
    });

    this.hud.bindPowerPanelActions({
      onToggleBus: (idx) => this.powerPuzzle.toggleBus(idx),
      onActivate: () => this.powerPuzzle.activatePower(),
      onClose: () => {
        this.closePowerPanel();
        this.audio.playButtonClick();
      },
    });

    this.hud.bindDecoderActions({
      onSelectFreq: (freq) => this.decodePuzzle.selectFrequency(freq),
      onShiftDelta: (delta) => this.decodePuzzle.adjustShift(delta),
      onSubmit: (rawInput) => this.decodePuzzle.submit(rawInput),
      onOpenJournal: () => {
        this.audio.playButtonClick();
        this.openJournal('terminal');
      },
      onClose: () => {
        this.closeModalToGame('terminal');
        this.audio.playButtonClick();
      },
    });

    this.hud.bindJournalActions({
      onNavigate: () => this.audio.playButtonClick(),
      onClose: () => {
        this.closeJournal();
        this.audio.playButtonClick();
      },
    });

    this.hud.bindEscapeOverrideActions({
      onSelectSector: (sector) => this.escapePuzzle.selectSector(sector),
      onSelectBand: (band) => this.escapePuzzle.selectBand(band),
      onSubmit: (pin, phrase) => this.escapePuzzle.submitOverride(pin, phrase),
      onOpenJournal: () => {
        this.audio.playButtonClick();
        this.openJournal('override');
      },
      onClose: () => {
        this.closeModalToGame('override');
        this.audio.playButtonClick();
      },
    });

    this.hud.bindVictoryActions({
      onRestart: () => {
        this.audio.playButtonClick();
        this.startGame();
      },
      onReturnToMenu: () => {
        this.audio.playButtonClick();
        this.returnToTitle();
      },
    });

    // Allow Escape key to cleanly close interactive modals without triggering Pause
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.code !== 'Escape') return;
      if (this.state === 'panel') {
        e.preventDefault();
        this.closePowerPanel();
        this.audio.playButtonClick();
      } else if (this.state === 'terminal') {
        e.preventDefault();
        this.closeModalToGame('terminal');
        this.audio.playButtonClick();
      } else if (this.state === 'override') {
        e.preventDefault();
        this.closeModalToGame('override');
        this.audio.playButtonClick();
      } else if (this.state === 'journal') {
        e.preventDefault();
        this.closeJournal();
        this.audio.playButtonClick();
      }
    });

    this.player.onFlashlightToggle = (isOn) => {
      this.hud.setFlashlightState(isOn);
      this.audio.playFlashlightClick(isOn);
    };

    this.player.onStep = (isRunning) => {
      this.audio.playFootstep(isRunning);
    };

    this.player.onCameraModeChange = (mode) => {
      this.hud.setCameraModeStatus(mode);
      this.characters.syncLouiseGameplay({
        ...this.player.getMotionState(),
        visible: this.state === 'playing',
      });
      this.hud.showClueToast({
        badge: 'CAMERA [V]',
        title: mode === 'thirdPerson' ? 'THIRD-PERSON CAMERA' : 'FIRST-PERSON CAMERA',
        message:
          mode === 'thirdPerson'
            ? 'Over-the-shoulder third-person view active. Press [V] to toggle.'
            : 'First-person view active. Press [V] to return to third-person.',
        duration: 2400,
      });
    };

    this.player.onInteract = () => {
      // 1. Prioritize raycast-targeted Puzzle 1-4 objects & play synchronized Louise gesture
      const hitResult = this.interaction.interact();
      if (hitResult) {
        this._triggerLouiseInteraction(hitResult.target, hitResult.targetPos);
        return;
      }

      // 2. Fallback to proximity landmark inspection (Signal Chamber, Substation, Locked Exit)
      const isThird = this.player.cameraMode === 'thirdPerson';
      const lm = this.colliders.getFocusedLandmark(
        this.player.position,
        isThird
          ? this.player.getCharacterForward(this._charFwdTemp)
          : this.player.getLookDirection()
      );
      if (lm) {
        this.player.faceWorldPoint(lm.position);
        this.characters.triggerInteractionPose('note', lm.position);
        this.audio.playAlertBeep(Boolean(lm.locked), lm.position);
        this.hud.showClueToast({
          badge: lm.badge,
          title: 'FACILITY INSPECTION',
          message: lm.message,
          locked: Boolean(lm.locked),
          duration: 4200,
        });
      }
    };

    this.player.onJournalRequested = () => {
      if (this.state === 'playing') {
        this.audio.playButtonClick();
        this.openJournal('playing');
      } else if (this.state === 'terminal') {
        this.audio.playButtonClick();
        this.openJournal('terminal');
      } else if (this.state === 'override') {
        this.audio.playButtonClick();
        this.openJournal('override');
      } else if (this.state === 'journal') {
        this.audio.playButtonClick();
        this.closeJournal();
      }
    };

    this.player.onHintRequested = () => {
      if (this.state !== 'playing') return;
      this.hintsUsed += 1;
      if (!this.puzzle.doorUnlocked) {
        this.puzzle.showHint();
      } else if (!this.powerPuzzle.powerRestored) {
        this.powerPuzzle.showHint();
      } else if (!this.decodePuzzle.solved) {
        this.decodePuzzle.showHint();
      } else if (!this.escapePuzzle.escapeAuthorized) {
        this.escapePuzzle.showHint();
      } else {
        this.finalPuzzle.showHint();
      }
    };

    // If Pointer Lock exits while playing (e.g., player presses Esc), open Pause Menu
    this.player.onPointerLockLost = () => {
      if (this.state === 'playing') {
        this.pauseGame();
      }
    };

    this.player.onPauseRequested = () => {
      if (this.state === 'playing') {
        this.pauseGame();
      } else if (this.state === 'paused') {
        this.resumeGame();
      }
    };

    // Clicking the viewport while playing re-captures Pointer Lock if it was lost
    this.graphics.renderer.domElement.addEventListener('click', () => {
      if (this.state === 'playing' && !this.player.isLocked) {
        this.player.requestLock();
      }
    });
  }

  /**
   * Opens the interactive Sector C Electrical Breaker Panel without triggering Pause.
   */
  openPowerPanel() {
    this._openModalAfterGesture('panel');
  }

  /**
   * Closes the Electrical Breaker Panel and seamlessly restores movement & Pointer Lock.
   */
  closePowerPanel() {
    this.closeModalToGame('panel');
  }

  /**
   * Opens the Main Command Signal Decoder Terminal without triggering Pause.
   */
  openDecoderTerminal() {
    this._openModalAfterGesture('terminal');
  }

  /**
   * Opens the Main Command Emergency Escape Override Terminal (Puzzle 4).
   */
  openEscapeOverride() {
    this._openModalAfterGesture('override');
  }

  /**
   * Gives Louise a crisp 0.28s physical reach/typing lead-in in third-person before the modal opens.
   */
  _openModalAfterGesture(modalState) {
    if (this._modalDelayTimer !== null) {
      window.clearTimeout(this._modalDelayTimer);
      this._modalDelayTimer = null;
    }
    this.state = 'interacting';
    this.player.setEnabled(false);
    this.player.exitLock();
    this.characters.playClip('louise', 'idle', 0.16);

    const delayMs = this.player.cameraMode === 'thirdPerson' && this.characters.isLouiseReady() ? 280 : 0;
    if (delayMs === 0) {
      this.state = modalState;
      this.hud.setGameState(modalState);
      return;
    }

    this._modalDelayTimer = window.setTimeout(() => {
      this._modalDelayTimer = null;
      if (this.state !== 'interacting') return;
      this.state = modalState;
      this.hud.setGameState(modalState);
    }, delayMs);
  }

  /**
   * Opens the Field Journal modal to review discovered clues.
   * @param {'playing' | 'terminal' | 'override'} [returnState]
   */
  openJournal(returnState) {
    const fallback =
      this.state === 'terminal' || this.state === 'override' ? this.state : 'playing';
    const resolved = returnState || fallback;
    this._journalReturnState =
      resolved === 'terminal' || resolved === 'override' ? resolved : 'playing';
    this.state = 'journal';
    this.player.setEnabled(false);
    this.player.exitLock();
    this.characters.playClip('louise', 'idle', 0.16);
    this.hud.setGameState('journal');
  }

  /**
   * Closes the Field Journal and returns to either the active terminal modal or gameplay.
   */
  closeJournal() {
    if (this.state !== 'journal') return;
    if (this._journalReturnState === 'terminal' || this._journalReturnState === 'override') {
      const target = this._journalReturnState;
      this._journalReturnState = 'playing';
      this.state = target;
      this.player.setEnabled(false);
      this.hud.setGameState(target);
      return;
    }
    this.closeModalToGame('journal');
  }

  /**
   * Orients Louise toward the interacted object and triggers a matching procedural skeletal pose.
   */
  _triggerLouiseInteraction(target, targetPos) {
    if (!target || !targetPos) return;
    this.player.faceWorldPoint(targetPos);

    const id = target.id || '';
    let poseType = 'note';
    let sustained = false;

    if (id.startsWith('drawer_')) {
      poseType = 'drawer';
    } else if (id === 'security_keycard' || id === 'master_keycard_item') {
      poseType = 'pickup';
    } else if (id === 'control_door_reader' || id === 'exit_airlock_kiosk') {
      poseType = 'reader';
    } else if (id === 'ctrl_electrical_panel' || id === 'security_station_console') {
      poseType = 'panel';
      sustained = id === 'ctrl_electrical_panel';
    } else if (
      id === 'command_terminal' ||
      id === 'command_escape_override' ||
      id === 'terminal_east' ||
      id === 'ctrl_terminal'
    ) {
      poseType = 'computer';
      sustained = id === 'command_terminal' || id === 'command_escape_override';
    }

    this.characters.triggerInteractionPose(poseType, targetPos, { sustained });
  }

  /**
   * Closes an interactive puzzle/journal modal and restores movement & Pointer Lock.
   */
  closeModalToGame(expectedState) {
    if (this.state !== expectedState) return;
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    this.characters.clearSustainedInteraction();
    this._journalReturnState = 'playing';
    this.state = 'playing';
    this.player.setEnabled(true);
    this.hud.setGameState('playing');
    this.player.requestLock();
  }

  _clearEndingTimer() {
    if (this._modalDelayTimer !== null) {
      window.clearTimeout(this._modalDelayTimer);
      this._modalDelayTimer = null;
    }
    if (this._endingSafetyTimer !== null) {
      window.clearTimeout(this._endingSafetyTimer);
      this._endingSafetyTimer = null;
    }
  }

  _resetAtmosphere() {
    this.graphics.renderer.toneMappingExposure = 1.15;
    if (this._endingFollowLight) {
      this._endingFollowLight.intensity = 0;
    }
    if (this.graphics.scene.background?.isColor) {
      this.graphics.scene.background.copy(this._interiorAtmosphereColor);
    }
    if (this.graphics.scene.fog) {
      this.graphics.scene.fog.color.copy(this._interiorAtmosphereColor);
      this.graphics.scene.fog.density = 0.038;
    }
  }

  /**
   * Starts a fresh new game with full puzzle, power, signal, escape, statistics, and player reset.
   */
  startGame() {
    this._clearEndingTimer();
    this.audio.init();
    this.audio.stopVictoryCelebration();
    this.hud.stopAllCelebrations();
    this.audio.setMode('playing');
    this._journalReturnState = 'playing';
    this.activePlaySeconds = 0;
    this.hintsUsed = 0;
    this.wrongAttempts = 0;
    this._endingElapsed = 0;
    this._endingStartMs = 0;
    this._endingTitleAudioTriggered = false;
    this._resetAtmosphere();

    this.puzzle.reset();
    this.powerPuzzle.reset();
    this.decodePuzzle.reset();
    this.escapePuzzle.reset();
    this.finalPuzzle.reset();
    this.characters.reset();
    this.npcs.reset();

    this.player.toggleFlashlight(false);
    this.player.resetToSpawn();
    this.hud.setCameraModeStatus(this.player.cameraMode);
    this.characters.clearSustainedInteraction();
    this.characters.syncLouiseGameplay({
      ...this.player.getMotionState(),
      visible: true,
    });
    this.player.setEnabled(true);
    this.state = 'playing';
    this.hud.setGameState('playing');
    this.player.requestLock();
  }

  pauseGame() {
    this.state = 'paused';
    this.player.setEnabled(false);
    this.player.exitLock();
    this.audio.setMode('paused');
    this.hud.setGameState('paused');
  }

  resumeGame() {
    this.audio.init();
    this.audio.setMode('playing');
    this.state = 'playing';
    this.player.setEnabled(true);
    this.hud.setGameState('playing');
    this.player.requestLock();
  }

  returnToTitle() {
    this._clearEndingTimer();
    this.audio.stopVictoryCelebration();
    this.hud.stopAllCelebrations();
    this._journalReturnState = 'playing';
    this.activePlaySeconds = 0;
    this.hintsUsed = 0;
    this.wrongAttempts = 0;
    this._endingElapsed = 0;
    this._endingStartMs = 0;
    this._endingTitleAudioTriggered = false;
    this._resetAtmosphere();

    this.puzzle.reset();
    this.powerPuzzle.reset();
    this.decodePuzzle.reset();
    this.escapePuzzle.reset();
    this.finalPuzzle.reset();
    this.characters.reset();
    this.npcs.reset();

    this.player.toggleFlashlight(false);
    this.player.resetToSpawn();
    this.state = 'start';
    this.player.setEnabled(false);
    this.player.exitLock();
    this.audio.setMode('menu');
    this.hud.setGameState('start');
  }

  /**
   * Begins the real-time 3D cinematic ending once the player crosses the exit threshold.
   */
  triggerCinematicEnding() {
    if (this.state === 'ending' || this.state === 'victory') return;
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    this.state = 'ending';
    this._endingElapsed = 0;
    this._endingStartMs = performance.now();
    this._endingTitleAudioTriggered = false;
    this._endingStartPos.copy(this.graphics.camera.position);
    this._endingStartQuat.copy(this.graphics.camera.quaternion);
    this._endingEscapeStartX = THREE.MathUtils.clamp(this.player.position.x, -0.75, 0.75);
    this._endingEscapeStartZ = Math.min(-25.6, this.player.position.z);

    this.player.setEnabled(false);
    this.player.exitLock();
    if (this.characters.isLouiseReady()) {
      this.player.toggleFlashlight(false);
      this.characters.setLouiseBodyMode('thirdPerson');
      this.characters.syncLouiseCinematic({
        x: this._endingEscapeStartX,
        y: 0,
        z: this._endingEscapeStartZ,
        yaw: Math.PI,
        clip: 'run',
        timeScale: 1.0,
      });
      this._endingFollowLight.intensity = 22;
    }
    this.audio.setMode('ending');
    try {
      this.audio.playEndingCinematicSoundtrack();
    } catch {
      // Keep cinematic visuals running smoothly even if audio fails
    }
    this.hud.updateCinematicEnding({ caption: '', curtainOpacity: 0, showTitle: false });
    this.hud.setGameState('ending');

    // Guaranteed transition to Victory Screen even if rAF slows on low-FPS GPUs
    this._clearEndingTimer();
    this._endingSafetyTimer = window.setTimeout(() => {
      if (this.state === 'ending') {
        this.showVictoryScreen();
      }
    }, Math.round((ENDING_DURATION_SEC + 0.25) * 1000));
  }

  _getCompletedPuzzleCount() {
    return (
      (this.puzzle.doorUnlocked ? 1 : 0) +
      (this.powerPuzzle.powerRestored ? 1 : 0) +
      (this.decodePuzzle.solved ? 1 : 0) +
      (this.escapePuzzle.escapeAuthorized ? 1 : 0) +
      (this.finalPuzzle.clearanceGranted ? 1 : 0)
    );
  }

  showVictoryScreen() {
    if (this.state === 'victory') return;
    this._clearEndingTimer();
    this.state = 'victory';
    this.characters.setLouiseVisible(false);
    this._resetAtmosphere();
    try {
      this.audio.setMode('victory');
      this.audio.playVictoryCelebration();
    } catch {
      // Never block Victory Screen UI on audio transitions
    }
    this.hud.setGameState('victory');
    this.hud.updateVictoryStats({
      elapsedSeconds: this.activePlaySeconds,
      puzzlesCompleted: this._getCompletedPuzzleCount(),
      totalPuzzles: 5,
      hintsUsed: this.hintsUsed,
      wrongAttempts: this.wrongAttempts,
    });
    this.hud.startVictoryCelebration();
  }

  _updateEndingCinematic(dt) {
    const wallElapsed = (performance.now() - this._endingStartMs) / 1000;
    this._endingElapsed = Math.max(this._endingElapsed + dt, wallElapsed);
    const t = this._endingElapsed;

    if (this.characters.isLouiseReady()) {
      // Third-person cinematic escape: Louise sprints out of the facility & down the winding forest trail
      const runDist = t * 3.72;
      const lz = this._endingEscapeStartZ - runDist;
      const tunnelBlend = THREE.MathUtils.clamp((-34.2 - lz) / 2.2, 0, 1);

      let lx;
      let ly;
      if (lz >= -34.2) {
        const alignT = THREE.MathUtils.clamp(runDist / 4.5, 0, 1);
        lx = THREE.MathUtils.lerp(this._endingEscapeStartX, 0, alignT);
        ly = 0;
      } else {
        lx = this.environment.getForestPathX(lz) * tunnelBlend;
        ly = this.environment.getForestGroundHeight(lx, lz);
      }

      const lookAheadZ = lz - 0.45;
      const lookAheadX = lookAheadZ < -34.2 ? this.environment.getForestPathX(lookAheadZ) : 0;
      const runYaw = Math.atan2(lookAheadX - lx, lookAheadZ - lz);

      this.characters.syncLouiseCinematic({
        x: lx,
        y: ly,
        z: lz,
        yaw: runYaw,
        clip: 'run',
        timeScale: 1.02,
      });

      // Track Louise with cool moonlit rim highlight that fades as she disappears into the forest darkness
      const rimFade = 1 - THREE.MathUtils.clamp((t - 7.3) / 2.9, 0, 1);
      this._endingFollowLight.intensity = 22 * rimFade;
      this._endingFollowLight.position.set(lx - 2.0, ly + 4.4, lz + 1.8);
      this._endingFollowLight.target.position.set(lx, ly + 1.0, lz);
      this._endingFollowLight.target.updateMatrixWorld();

      // Cinematic camera: 1) Tunnel chase -> 2) Clearing crane arc -> 3) Hold as she vanishes into pines
      const arcMix = THREE.MathUtils.smoothstep(t, 2.3, 5.5);
      const holdMix = THREE.MathUtils.smoothstep(t, 6.7, 8.1);
      const camAnchorZ = this._endingEscapeStartZ - 6.7 * 3.72 + 3.8; // Hold near Z ~ -46.8
      const followCamZ = Math.min(-24.85, lz + 2.65 + arcMix * 1.15);
      const camZ = THREE.MathUtils.lerp(followCamZ, camAnchorZ, holdMix);
      const camAnchorX = this.environment.getForestPathX(camAnchorZ) + 2.85;
      const followCamX = lz >= -34.0
        ? THREE.MathUtils.clamp(lx + 0.68, -1.25, 1.25)
        : lx + 0.68 + arcMix * 2.15;
      const camX = THREE.MathUtils.lerp(followCamX, camAnchorX, holdMix);
      const camY = ly + 1.82 + arcMix * 0.72 + holdMix * 0.32;

      this._endingCamPos.set(camX, camY, camZ);
      const camEnter = THREE.MathUtils.clamp(t / 1.15, 0, 1);
      const enterEase = camEnter * camEnter * (3 - 2 * camEnter);
      this.graphics.camera.position.lerpVectors(this._endingStartPos, this._endingCamPos, enterEase);

      const tiltUp = THREE.MathUtils.smoothstep(t, 7.6, 10.6);
      this._endingLookTarget.set(
        THREE.MathUtils.lerp(lx, lx - 1.2, tiltUp),
        ly + 1.28 + tiltUp * 2.9,
        lz - 2.4 - tiltUp * 5.0
      );
      this._endingLookMatrix.lookAt(
        this.graphics.camera.position,
        this._endingLookTarget,
        THREE.Object3D.DEFAULT_UP
      );
      this._endingTargetQuat.setFromRotationMatrix(this._endingLookMatrix);

      const lookEase = THREE.MathUtils.clamp(t / 1.2, 0, 1);
      this.graphics.camera.quaternion.slerpQuaternions(
        this._endingStartQuat,
        this._endingTargetQuat,
        lookEase
      );
    } else {
      // Graceful fallback camera glide if character FBX failed or is still loading
      const moveT = THREE.MathUtils.clamp(t / 9.2, 0, 1);
      const ease = moveT < 0.5 ? 4 * moveT * moveT * moveT : 1 - Math.pow(-2 * moveT + 2, 3) / 2;

      this.graphics.camera.position.lerpVectors(this._endingStartPos, this._endingTargetPos, ease);
      this.graphics.camera.position.y += Math.sin(t * 2.2) * 0.025 * (1 - moveT);

      this._endingLookTarget.set(-2.2 * ease, 2.05 + ease * 3.35, -66.0);
      this._endingLookMatrix.lookAt(
        this.graphics.camera.position,
        this._endingLookTarget,
        THREE.Object3D.DEFAULT_UP
      );
      this._endingTargetQuat.setFromRotationMatrix(this._endingLookMatrix);

      const lookEase = THREE.MathUtils.clamp(t / 3.2, 0, 1);
      this.graphics.camera.quaternion.slerpQuaternions(
        this._endingStartQuat,
        this._endingTargetQuat,
        lookEase
      );
    }

    // Smoothly transition interior bunker fog to clearer moonlit forest night air
    const outdoorMix = THREE.MathUtils.clamp((t - 2.2) / 5.8, 0, 1);
    if (this.graphics.scene.background?.isColor) {
      this.graphics.scene.background.lerpColors(
        this._interiorAtmosphereColor,
        this._forestAtmosphereColor,
        outdoorMix
      );
    }
    if (this.graphics.scene.fog) {
      this.graphics.scene.fog.color.lerpColors(
        this._interiorAtmosphereColor,
        this._forestAtmosphereColor,
        outdoorMix
      );
      this.graphics.scene.fog.density = 0.038 - outdoorMix * 0.027;
    }

    // Gentle outdoor moonlight exposure lift without blowing out the escape corridor
    const lightBoost = THREE.MathUtils.clamp((t - 4.4) / 4.2, 0, 1);
    this.graphics.renderer.toneMappingExposure = 1.12 + lightBoost * 0.14;
    this.audio.updateListener(this.graphics.camera);

    // 2. Story beats & title reveal
    let caption = '';
    if (t >= 0.6 && t < 3.1) {
      caption = 'You escaped Sub-Level 4.';
    } else if (t >= 3.3 && t < 5.9) {
      caption = 'Project Aether was never officially acknowledged.';
    } else if (t >= 6.1 && t < 8.7) {
      caption = 'But as you disappeared into the darkness...';
    } else if (t >= 8.9 && t < 10.9) {
      caption = 'Another signal was received.';
    }

    const curtainOpacity = THREE.MathUtils.clamp((t - 8.6) / 2.0, 0, 1);
    const showTitle = t >= 11.4;

    if (showTitle && !this._endingTitleAudioTriggered) {
      this._endingTitleAudioTriggered = true;
      this.hud.startEndingTitleCelebration();
    }

    this.hud.updateCinematicEnding({ caption, curtainOpacity, showTitle });

    if (t >= ENDING_DURATION_SEC) {
      this.showVictoryScreen();
    }
  }

  /**
   * Updates animated 3D props (Signal Chamber rings, server rack LEDs, emergency lights, puzzles).
   */
  _updateWorldAnimations(dt) {
    for (const item of this.props.animatedObjects) {
      if (item.type === 'apparatus') {
        item.core.rotation.y += dt * 0.7;
        item.core.rotation.x += dt * 0.4;
        item.ring1.rotation.x += dt * 0.85;
        item.ring1.rotation.y += dt * 0.45;
        item.ring2.rotation.z -= dt * 0.65;
        item.ring2.rotation.x -= dt * 0.35;
        item.coreMat.emissiveIntensity = 2.0 + Math.sin(this.elapsedTime * 3.0) * 0.45;
      } else if (item.type === 'serverLeds') {
        for (const led of item.leds) {
          const on = Math.sin(this.elapsedTime * led.speed + led.phase) > -0.25;
          led.mesh.visible = on;
        }
      }
    }

    if (this.powerPuzzle.powerRestored && !this.npcs.powerRestored) {
      this.npcs.setPowerRestored(true);
    }
    if (this.escapePuzzle.escapeAuthorized && !this.npcs.escapeAuthorized) {
      this.npcs.setEscapeAuthorized(true);
    }

    this.environment.update(this.elapsedTime, dt);
    if (this.state !== 'playing') {
      this.characters.update(dt);
    }
    this.npcs.update(dt, this.player.position);
    this.puzzle.update(dt);
    this.powerPuzzle.update(dt);
    this.decodePuzzle.update(dt, this.elapsedTime);
    this.escapePuzzle.update(dt, this.elapsedTime, this.player.position);
    this.finalPuzzle.update(dt, this.elapsedTime);
  }

  loop() {
    requestAnimationFrame(this._animate);

    // Cap delta time to avoid physics/animation jumps after tab switching
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsedTime += dt;

    // Exclude paused, title, ending, and victory states from completion time
    if (
      this.state === 'playing' ||
      this.state === 'interacting' ||
      this.state === 'panel' ||
      this.state === 'terminal' ||
      this.state === 'override' ||
      this.state === 'journal'
    ) {
      this.activePlaySeconds += dt;
    }

    this._updateWorldAnimations(dt);
    if (this.state === 'terminal') {
      this.decodePuzzle.drawModalWaveform(this.elapsedTime);
    }

    if (this.state === 'ending') {
      this._updateEndingCinematic(dt);
    } else if (this.state === 'start') {
      // Gentle cinematic camera orbit around the Main Laboratory Signal Chamber
      const angle = this.elapsedTime * 0.16;
      const radius = 5.4;
      this.graphics.camera.position.set(
        Math.sin(angle) * radius,
        2.15 + Math.sin(this.elapsedTime * 0.4) * 0.15,
        -0.5 + Math.cos(angle) * radius
      );
      this.graphics.camera.lookAt(0, 1.35, -0.5);
    } else if (this.state === 'playing') {
      this.player.update(dt);
      this.characters.syncLouiseGameplay({
        ...this.player.getMotionState(),
        visible: true,
      });
      this.characters.update(dt);
      if (this.characters.getLouiseRightHandWorldPos(this._handPosTemp)) {
        this.player.setHandWorldPosition(this._handPosTemp);
      } else {
        this.player.setHandWorldPosition(null);
      }
      this.hud.setLockBannerVisible(!this.player.isLocked);

      const zone = this.colliders.getZoneAt(this.player.position.x, this.player.position.z);
      this.hud.setZone(zone);
      this.audio.setRoomAcoustic(zone);
      this.audio.updateListener(this.graphics.camera);

      // Raycast + third-person character-centric targeting takes precedence over general landmark prompts
      const isThird = this.player.cameraMode === 'thirdPerson';
      const rayTarget = this.interaction.update(
        this.elapsedTime,
        isThird ? this.player.position : null,
        isThird ? this.player.getCharacterForward(this._charFwdTemp) : null
      );
      if (rayTarget) {
        this.hud.setFocusedTarget(rayTarget);
      } else {
        const lm = this.colliders.getFocusedLandmark(
          this.player.position,
          isThird
            ? this.player.getCharacterForward(this._charFwdTemp)
            : this.player.getLookDirection()
        );
        this.hud.setFocusedTarget(
          lm ? { badge: lm.badge, locked: lm.locked, prompt: lm.message } : null
        );
      }
    }

    this.graphics.render();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__lastSignalGame = new LastSignalGame();
});
