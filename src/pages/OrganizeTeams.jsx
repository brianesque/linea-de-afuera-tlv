import React, { useState, useEffect } from "react";
import { torneos as torneosApi, players as playersApi, equipos as equiposApi, partidos as partidosApi, torneoJugadores } from "@/api/db";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import PlayerSelector from "../components/organize/PlayerSelector";
import CaptainSelector from "../components/organize/CaptainSelector";
import OrganizationMethodSelector from "../components/organize/OrganizationMethodSelector";
import ManualTeamOrganizer from "../components/organize/ManualTeamOrganizer";

// ─── Algorithmic team balancing (replaces LLM) ───────────────────────────────
function balanceTeams(playersData, numTeams, captainIds) {
  const effectiveRating = (p) =>
    p.genero === 'masculino' ? p.calificacion + 0.5 : p.calificacion;

  const teamsArr = captainIds.map((captainId, i) => ({
    numero: i + 1,
    capitan_id: captainId,
    jugadores_ids: [captainId],
    totalRating: effectiveRating(playersData.find(p => p.id === captainId) || { calificacion: 3, genero: 'masculino' }),
  }));

  const remaining = playersData
    .filter(p => !captainIds.includes(p.id))
    .sort((a, b) => effectiveRating(b) - effectiveRating(a));

  // Distribute women first if possible
  const women = remaining.filter(p => p.genero === 'femenino');
  const men = remaining.filter(p => p.genero !== 'femenino');

  const addToWeakestTeam = (player) => {
    const weakest = teamsArr.reduce((a, b) => a.totalRating <= b.totalRating ? a : b);
    weakest.jugadores_ids.push(player.id);
    weakest.totalRating += effectiveRating(player);
  };

  women.forEach(addToWeakestTeam);
  men.forEach(addToWeakestTeam);

  const animales = [
    { animal: "Tigres", origen: "Asia" },
    { animal: "Lobos", origen: "Europa" },
    { animal: "Delfines", origen: "Mediterráneo" },
    { animal: "Águilas", origen: "América" },
    { animal: "Leones", origen: "África" },
    { animal: "Osos", origen: "Norte América" },
    { animal: "Panteras", origen: "Amazonas" },
    { animal: "Halcones", origen: "Oriente" },
  ];

  return teamsArr.map((t, index) => {
    const a = animales[index] || { animal: "Guerreros", origen: "TLV" };
    return {
      id: `team-${index}`,
      nombre: `Equipo ${t.numero} - ${a.animal} de ${a.origen}`,
      numero: t.numero,
      capitan_id: t.capitan_id,
      jugadores_ids: t.jugadores_ids,
    };
  });
}

export default function OrganizeTeams() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const urlParams = new URLSearchParams(window.location.search);
  const tournamentId = urlParams.get('id');

  const [step, setStep] = useState(1);
  const [selectedPlayerIds, setSelectedPlayerIds] = useState([]);
  const [captains, setCaptains] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [organizationMethod, setOrganizationMethod] = useState(null);
  const [teams, setTeams] = useState([]);
  const [unassignedPlayers, setUnassignedPlayers] = useState([]);
  const [isOrganizing, setIsOrganizing] = useState(false);

  const { data: tournament } = useQuery({
    queryKey: ['tournament', tournamentId],
    queryFn: () => torneosApi.get(tournamentId),
    enabled: !!tournamentId,
  });

  const { data: allPlayers = [] } = useQuery({
    queryKey: ['players'],
    queryFn: playersApi.list,
  });

  const { data: existingParticipantes = [] } = useQuery({
    queryKey: ['torneo-jugadores', tournamentId],
    queryFn: () => torneoJugadores.byTorneo(tournamentId),
    enabled: !!tournamentId,
  });

  const { data: matches = [] } = useQuery({
    queryKey: ['partidos', tournamentId],
    queryFn: () => partidosApi.byTorneo(tournamentId),
    enabled: !!tournamentId,
  });

  const updateTournamentMutation = useMutation({
    mutationFn: ({ id, data }) => torneosApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tournament', tournamentId] });
    },
  });

  useEffect(() => {
    if (existingParticipantes.length > 0) {
      setSelectedPlayerIds(existingParticipantes.map(p => p.id));
    }
  }, [existingParticipantes]);

  if (!tournamentId || !tournament) {
    return (
      <div className="min-h-screen p-4 md:p-8 flex items-center justify-center">
        <p>Cargando...</p>
      </div>
    );
  }

  const tournamentStarted = matches.some(m => m.estado === 'finalizado');
  if (tournamentStarted) {
    return (
      <div className="min-h-screen p-4 md:p-8 flex items-center justify-center">
        <div className="text-center space-y-4">
          <p className="text-lg font-medium text-gray-700">El torneo ya comenzó</p>
          <p className="text-sm text-gray-500">No se pueden reorganizar los equipos una vez que se cargó el primer resultado.</p>
          <Button variant="outline" onClick={() => navigate(createPageUrl("TournamentDetail") + `?id=${tournamentId}`)}>
            <ArrowLeft className="w-4 h-4 mr-2" />
            Volver al torneo
          </Button>
        </div>
      </div>
    );
  }

  const selectedPlayers = allPlayers.filter(p => selectedPlayerIds.includes(p.id));
  const filteredPlayers = allPlayers.filter(p =>
    p.nombre.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const numTeams = Math.floor(selectedPlayerIds.length / tournament.jugadores_por_equipo);

  const handlePlayerToggle = (playerId) => {
    setSelectedPlayerIds(prev =>
      prev.includes(playerId)
        ? prev.filter(id => id !== playerId)
        : [...prev, playerId]
    );
  };

  const handleContinueToStep2 = async () => {
    await torneoJugadores.setForTorneo(tournamentId, selectedPlayerIds);
    setCaptains(Array(numTeams).fill(null));
    setStep(2);
  };

  const handleContinueToStep3 = () => {
    setStep(3);
  };

  const handleSelectMethod = async (method) => {
    setOrganizationMethod(method);

    if (method === 'manual') {
      const animales = [
        { animal: "Tigres", origen: "Asia" },
        { animal: "Lobos", origen: "Europa" },
        { animal: "Delfines", origen: "Mediterráneo" },
        { animal: "Águilas", origen: "América" },
        { animal: "Leones", origen: "África" },
        { animal: "Osos", origen: "Norte América" },
        { animal: "Panteras", origen: "Amazonas" },
        { animal: "Halcones", origen: "Oriente" },
      ];

      const initialTeams = captains.map((captainId, index) => {
        const animal = animales[index] || { animal: "Guerreros", origen: "TLV" };
        return {
          id: `team-${index}`,
          nombre: `Equipo ${index + 1} - ${animal.animal} de ${animal.origen}`,
          numero: index + 1,
          capitan_id: captainId,
          jugadores_ids: [captainId],
        };
      });

      setTeams(initialTeams);
      setUnassignedPlayers(selectedPlayerIds.filter(id => !captains.includes(id)));
      setStep(4);
    } else {
      await handleOrganizeWithAI();
    }
  };

  const handleOrganizeWithAI = async () => {
    setIsOrganizing(true);
    const playersData = selectedPlayers.map(p => ({
      id: p.id,
      nombre: p.nombre,
      calificacion: p.calificacion,
      genero: p.genero,
    }));

    const organizedTeams = balanceTeams(playersData, numTeams, captains.filter(Boolean));
    setTeams(organizedTeams);
    setUnassignedPlayers([]);
    setIsOrganizing(false);
    setStep(5);
  };

  const handleConfirmTeams = async () => {
    setIsOrganizing(true);

    // Limpiar equipos y partidos existentes
    await equiposApi.deleteByTorneo(tournamentId);
    await partidosApi.deleteByTorneo(tournamentId);

    // Asignar grupos si el formato es por grupos
    let teamsWithGroups = teams;
    if (tournament.formato === 'grupos') {
      const teamsPerGroup = Math.ceil(teams.length / 2);
      teamsWithGroups = teams.map((team, index) => ({
        ...team,
        grupo: index < teamsPerGroup ? 'A' : 'B',
      }));
    }

    // Crear equipos y sus jugadores
    const createdTeams = [];
    for (const team of teamsWithGroups) {
      const equipo = await equiposApi.create({
        torneo_id: tournamentId,
        nombre: team.nombre,
        numero: team.numero,
        grupo: team.grupo || null,
      });

      for (const jugadorId of team.jugadores_ids) {
        await equiposApi.addJugador(equipo.id, jugadorId, jugadorId === team.capitan_id);
      }

      createdTeams.push({ ...equipo, jugadores_ids: team.jugadores_ids, capitan_id: team.capitan_id });
    }

    // Generar fixture
    const startTime = new Date(tournament.fecha);
    const duracion = tournament.duracion_partido_min || 30;
    const matchesToCreate = [];

    if (tournament.formato === 'todos_contra_todos') {
      const allPairings = [];
      for (let i = 0; i < createdTeams.length; i++) {
        for (let j = i + 1; j < createdTeams.length; j++) {
          allPairings.push({ team1: createdTeams[i], team2: createdTeams[j] });
        }
      }

      const ordered = [];
      const teamLastPlayed = new Map();
      const remaining = [...allPairings];

      while (remaining.length > 0) {
        let bestIdx = 0;
        let bestScore = -1;
        for (let i = 0; i < remaining.length; i++) {
          const m = remaining[i];
          const t1Last = teamLastPlayed.get(m.team1.id) ?? -Infinity;
          const t2Last = teamLastPlayed.get(m.team2.id) ?? -Infinity;
          const score = Math.min(ordered.length - t1Last, ordered.length - t2Last);
          if (score > bestScore) { bestScore = score; bestIdx = i; }
        }
        const sel = remaining.splice(bestIdx, 1)[0];
        ordered.push(sel);
        teamLastPlayed.set(sel.team1.id, ordered.length - 1);
        teamLastPlayed.set(sel.team2.id, ordered.length - 1);
      }

      ordered.forEach((m, index) => {
        const matchTime = new Date(startTime.getTime() + index * duracion * 60000);
        matchesToCreate.push({
          torneo_id: tournamentId,
          equipo1_id: m.team1.id,
          equipo2_id: m.team2.id,
          numero_partido: index + 1,
          horario_estimado: matchTime.toISOString(),
          estado: 'pendiente',
          fase: 'fase_grupos',
        });
      });
    } else if (tournament.formato === 'grupos') {
      const grupoA = createdTeams.filter(t => t.grupo === 'A');
      const grupoB = createdTeams.filter(t => t.grupo === 'B');
      let matchNumber = 1;

      for (let i = 0; i < grupoA.length; i++) {
        for (let j = i + 1; j < grupoA.length; j++) {
          const matchTime = new Date(startTime.getTime() + (matchNumber - 1) * duracion * 60000);
          matchesToCreate.push({
            torneo_id: tournamentId,
            equipo1_id: grupoA[i].id,
            equipo2_id: grupoA[j].id,
            numero_partido: matchNumber++,
            horario_estimado: matchTime.toISOString(),
            estado: 'pendiente',
            fase: 'fase_grupos',
            grupo: 'A',
          });
        }
      }

      for (let i = 0; i < grupoB.length; i++) {
        for (let j = i + 1; j < grupoB.length; j++) {
          const matchTime = new Date(startTime.getTime() + (matchNumber - 1) * duracion * 60000);
          matchesToCreate.push({
            torneo_id: tournamentId,
            equipo1_id: grupoB[i].id,
            equipo2_id: grupoB[j].id,
            numero_partido: matchNumber++,
            horario_estimado: matchTime.toISOString(),
            estado: 'pendiente',
            fase: 'fase_grupos',
            grupo: 'B',
          });
        }
      }
    }

    for (const partido of matchesToCreate) {
      await partidosApi.create(partido);
    }

    await updateTournamentMutation.mutateAsync({
      id: tournamentId,
      data: { estado: 'equipos_armados' },
    });

    setIsOrganizing(false);
    navigate(createPageUrl(`TournamentResults?id=${tournamentId}`));
  };

  const handleBackFromReview = () => {
    setUnassignedPlayers([]);
    setStep(4);
  };

  const stepTitles = {
    1: 'Selecciona los jugadores que participarán',
    2: 'Elige los capitanes de cada equipo',
    3: '¿Cómo deseas organizar los equipos?',
    4: 'Arrastra jugadores para formar los equipos',
    5: 'Revisa los equipos organizados',
  };

  return (
    <div className="min-h-screen p-4 md:p-8">
      <div className="max-w-7xl mx-auto">
        <div className="flex items-center gap-4 mb-6">
          <Button
            variant="outline"
            size="icon"
            onClick={() => navigate(createPageUrl(`TournamentDetail?id=${tournamentId}`))}
            className="border-2 border-orange-200 hover:bg-orange-50"
          >
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Organizar Equipos</h1>
            <p className="text-gray-600">{stepTitles[step]}</p>
          </div>
        </div>

        {/* Progress */}
        <div className="mb-8">
          <div className="flex items-center gap-2">
            <div className={`flex-1 h-2 rounded-full ${step >= 1 ? 'bg-sky-500' : 'bg-gray-200'}`} />
            <div className={`flex-1 h-2 rounded-full ${step >= 2 ? 'bg-sky-500' : 'bg-gray-200'}`} />
            <div className={`flex-1 h-2 rounded-full ${step >= 3 ? 'bg-sky-500' : 'bg-gray-200'}`} />
            <div className={`flex-1 h-2 rounded-full ${step >= 4 ? 'bg-sky-500' : 'bg-gray-200'}`} />
          </div>
          <div className="flex justify-between mt-2 text-sm font-medium">
            <span className={step >= 1 ? 'text-sky-600' : 'text-gray-400'}>Jugadores</span>
            <span className={step >= 2 ? 'text-sky-600' : 'text-gray-400'}>Capitanes</span>
            <span className={step >= 3 ? 'text-sky-600' : 'text-gray-400'}>Método</span>
            <span className={step >= 4 ? 'text-sky-600' : 'text-gray-400'}>Organizar</span>
          </div>
        </div>

        {step === 1 && (
          <PlayerSelector
            allPlayers={filteredPlayers}
            selectedPlayerIds={selectedPlayerIds}
            onPlayerToggle={handlePlayerToggle}
            searchTerm={searchTerm}
            setSearchTerm={setSearchTerm}
            numTeams={numTeams}
            playersPerTeam={tournament.jugadores_por_equipo}
            onContinue={handleContinueToStep2}
          />
        )}

        {step === 2 && (
          <CaptainSelector
            selectedPlayers={selectedPlayers}
            captains={captains}
            setCaptains={setCaptains}
            numTeams={numTeams}
            onBack={() => setStep(1)}
            onOrganize={handleContinueToStep3}
            isOrganizing={false}
          />
        )}

        {step === 3 && (
          <OrganizationMethodSelector onSelectMethod={handleSelectMethod} />
        )}

        {step === 4 && (
          <ManualTeamOrganizer
            teams={teams}
            unassignedPlayers={unassignedPlayers}
            onTeamsChange={setTeams}
            onUnassignedChange={setUnassignedPlayers}
            onBack={() => setStep(3)}
            onConfirm={handleConfirmTeams}
            isConfirming={isOrganizing}
            playersData={selectedPlayers}
            playersPerTeam={tournament.jugadores_por_equipo}
          />
        )}

        {step === 5 && (
          <ManualTeamOrganizer
            teams={teams}
            unassignedPlayers={unassignedPlayers}
            onTeamsChange={setTeams}
            onUnassignedChange={setUnassignedPlayers}
            onBack={handleBackFromReview}
            onConfirm={handleConfirmTeams}
            isConfirming={isOrganizing}
            playersData={selectedPlayers}
            playersPerTeam={tournament.jugadores_por_equipo}
          />
        )}
      </div>
    </div>
  );
}
