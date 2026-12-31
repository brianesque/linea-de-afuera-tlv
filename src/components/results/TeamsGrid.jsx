import React, { useState, useMemo } from "react";
import { useAuth } from "@/lib/AuthContext";
import { equipos as equiposApi, partidos as partidosApi, torneoJugadores } from "@/api/db";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createPageUrl } from "@/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Crown, Star, TrendingUp, LayoutGrid, Table2, Download, Copy, Sparkles, Trophy, Search, Users, Pencil, Check, X, ArrowLeftRight, PlusCircle } from "lucide-react";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { toast } from "sonner";

export default function TeamsGrid({ teams, allPlayers, tournament, tournamentId, winnerTeamId, matches, hideRatings }) {
  const [viewMode, setViewMode] = useState("table");
  const [isReorganizing, setIsReorganizing] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [editingTeamId, setEditingTeamId] = useState(null);
  const [editingName, setEditingName] = useState("");
  const [swapInfo, setSwapInfo] = useState(null);
  const [showAddTeam, setShowAddTeam] = useState(false);
  const [newTeamPlayerIds, setNewTeamPlayerIds] = useState([]);
  const [isAddingTeam, setIsAddingTeam] = useState(false);
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();

  const canEditPreStart = isAdmin && (!matches || !matches.some(m => m.estado === 'finalizado'));

  const participantIds = useMemo(
    () => new Set(teams.flatMap(t => t.jugadores_ids ?? [])),
    [teams]
  );
  const nonParticipants = useMemo(
    () => allPlayers.filter(p => !participantIds.has(p.id)),
    [allPlayers, participantIds]
  );

  const filteredTeams = useMemo(() => {
    if (!searchTerm) return teams;
    return teams.filter(team => {
      if (team.nombre.toLowerCase().includes(searchTerm.toLowerCase())) return true;
      const teamPlayers = team.equipo_jugadores?.map(ej => ej.jugador)?.filter(Boolean) ?? [];
      return teamPlayers.some(player => player.nombre.toLowerCase().includes(searchTerm.toLowerCase()));
    });
  }, [teams, searchTerm]);

  const teamsByGroup = useMemo(() => {
    const grupoA = filteredTeams.filter(t => t.grupo === 'A');
    const grupoB = filteredTeams.filter(t => t.grupo === 'B');
    const sinGrupo = filteredTeams.filter(t => !t.grupo);
    return { grupoA, grupoB, sinGrupo, hasGroups: grupoA.length > 0 || grupoB.length > 0 };
  }, [filteredTeams]);

  const buildFixture = async (allTeams) => {
    const startTime = new Date(tournament.fecha);
    const duracion = tournament.duracion_partido_min || 30;
    if (tournament.formato === 'todos_contra_todos') {
      const pairings = [];
      for (let i = 0; i < allTeams.length; i++)
        for (let j = i + 1; j < allTeams.length; j++)
          pairings.push({ team1: allTeams[i], team2: allTeams[j] });
      const ordered = [];
      const lastPlayed = new Map();
      const pool = [...pairings];
      while (pool.length > 0) {
        let bestIdx = 0, bestScore = -1;
        for (let i = 0; i < pool.length; i++) {
          const m = pool[i];
          const score = Math.min(
            ordered.length - (lastPlayed.get(m.team1.id) ?? -Infinity),
            ordered.length - (lastPlayed.get(m.team2.id) ?? -Infinity)
          );
          if (score > bestScore) { bestScore = score; bestIdx = i; }
        }
        const sel = pool.splice(bestIdx, 1)[0];
        ordered.push(sel);
        lastPlayed.set(sel.team1.id, ordered.length - 1);
        lastPlayed.set(sel.team2.id, ordered.length - 1);
      }
      for (const [index, m] of ordered.entries()) {
        const matchTime = new Date(startTime.getTime() + index * duracion * 60000);
        await partidosApi.create({
          torneo_id: tournamentId,
          equipo1_id: m.team1.id,
          equipo2_id: m.team2.id,
          numero_partido: index + 1,
          horario_estimado: matchTime.toISOString(),
          estado: 'pendiente',
          fase: 'fase_grupos',
        });
      }
    }
  };

  const handleReorganize = async () => {
    setIsReorganizing(true);
    try {
      const previousCaptains = teams.map(t => t.equipo_jugadores?.find(ej => ej.es_capitan)?.jugador?.id).filter(Boolean);
      const participantes = await torneoJugadores.byTorneo(tournamentId);
      await equiposApi.deleteByTorneo(tournamentId);
      await partidosApi.deleteByTorneo(tournamentId);
      const numTeams = Math.floor(participantes.length / tournament.jugadores_por_equipo);
      const eff = (p) => p.genero === 'masculino' ? (p.calificacion || 3) + 0.5 : (p.calificacion || 3);
      const teamsArr = previousCaptains.slice(0, numTeams).map((cid, i) => ({
        numero: i + 1, capitan_id: cid, jugadores_ids: [cid],
        totalRating: eff(participantes.find(p => p.id === cid) || { calificacion: 3, genero: 'masculino' }),
      }));
      const remaining = participantes.filter(p => !previousCaptains.includes(p.id)).sort((a, b) => eff(b) - eff(a));
      const addToWeakest = (player) => {
        const w = teamsArr.reduce((a, b) => a.totalRating <= b.totalRating ? a : b);
        w.jugadores_ids.push(player.id); w.totalRating += eff(player);
      };
      remaining.filter(p => p.genero === 'femenino').forEach(addToWeakest);
      remaining.filter(p => p.genero !== 'femenino').forEach(addToWeakest);
      const animales = [
        { animal: "Tigres", origen: "Asia" }, { animal: "Lobos", origen: "Europa" },
        { animal: "Delfines", origen: "Mediterráneo" }, { animal: "Águilas", origen: "América" },
        { animal: "Leones", origen: "África" }, { animal: "Osos", origen: "Norte América" },
        { animal: "Panteras", origen: "Amazonas" }, { animal: "Halcones", origen: "Oriente" },
      ];
      const createdTeams = [];
      for (const [index, t] of teamsArr.entries()) {
        const a = animales[index] || { animal: "Guerreros", origen: "TLV" };
        const equipo = await equiposApi.create({ torneo_id: tournamentId, nombre: `Equipo ${t.numero} - ${a.animal} de ${a.origen}`, numero: t.numero, grupo: null });
        for (const jid of t.jugadores_ids) await equiposApi.addJugador(equipo.id, jid, jid === t.capitan_id);
        createdTeams.push({ ...equipo, jugadores_ids: t.jugadores_ids });
      }
      await buildFixture(createdTeams);
      queryClient.invalidateQueries({ queryKey: ['teams', tournamentId] });
      queryClient.invalidateQueries({ queryKey: ['matches', tournamentId] });
      toast.success("¡Equipos reorganizados exitosamente!");
    } catch (e) { toast.error("Error al reorganizar: " + e.message); }
    setIsReorganizing(false);
  };

  const renameTeamMutation = useMutation({
    mutationFn: ({ teamId, nombre }) => equiposApi.update(teamId, { nombre }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['teams', tournamentId] }); setEditingTeamId(null); toast.success("Nombre actualizado"); },
    onError: (e) => toast.error("Error: " + e.message),
  });

  const handleSaveName = (teamId) => {
    if (!editingName.trim()) return;
    renameTeamMutation.mutate({ teamId, nombre: editingName.trim() });
  };

  const handleSwapPlayer = async (newPlayerId) => {
    if (!swapInfo) return;
    const { teamId, playerId } = swapInfo;
    try {
      await equiposApi.removeJugador(teamId, playerId);
      await torneoJugadores.remove(tournamentId, playerId);
      await equiposApi.addJugador(teamId, newPlayerId, false);
      await torneoJugadores.add(tournamentId, newPlayerId);
      queryClient.invalidateQueries({ queryKey: ['teams', tournamentId] });
      queryClient.invalidateQueries({ queryKey: ['torneo-jugadores', tournamentId] });
      toast.success("Jugador reemplazado");
    } catch (e) { toast.error("Error al cambiar jugador: " + e.message); }
    setSwapInfo(null);
  };

  const handleAddTeam = async () => {
    if (newTeamPlayerIds.length === 0) { toast.error("Seleccioná al menos un jugador"); return; }
    setIsAddingTeam(true);
    try {
      const newTeamNumber = teams.length + 1;
      const newTeam = await equiposApi.create({ torneo_id: tournamentId, nombre: `Equipo ${newTeamNumber}`, numero: newTeamNumber, grupo: null });
      for (const pid of newTeamPlayerIds) {
        await equiposApi.addJugador(newTeam.id, pid, false);
        await torneoJugadores.add(tournamentId, pid);
      }
      await partidosApi.deleteByTorneo(tournamentId);
      const updatedTeams = await equiposApi.byTorneo(tournamentId);
      await buildFixture(updatedTeams);
      queryClient.invalidateQueries({ queryKey: ['teams', tournamentId] });
      queryClient.invalidateQueries({ queryKey: ['matches', tournamentId] });
      queryClient.invalidateQueries({ queryKey: ['torneo-jugadores', tournamentId] });
      toast.success("Equipo agregado y fixture reconstruido");
      setShowAddTeam(false);
      setNewTeamPlayerIds([]);
    } catch (e) { toast.error("Error al agregar equipo: " + e.message); }
    setIsAddingTeam(false);
  };

  const getTeamAvg = (team) => {
    const players = team.equipo_jugadores?.map(ej => ej.jugador)?.filter(Boolean) ?? [];
    if (!players.length) return "0.0";
    return (players.reduce((s, p) => s + (p.calificacion || 0), 0) / players.length).toFixed(1);
  };

  const handleCopyToClipboard = () => {
    let csv = "Equipo,Jugador,Género,Calificación,Rol,Promedio_Equipo\n";
    filteredTeams.forEach(team => {
      const tp = team.equipo_jugadores?.map(ej => ej.jugador)?.filter(Boolean) ?? [];
      const avg = getTeamAvg(team);
      tp.forEach(player => {
        const rol = team.equipo_jugadores?.find(ej => ej.jugador?.id === player.id)?.es_capitan ? "Capitán" : "Jugador";
        csv += `"${team.nombre}","${player.nombre}",${player.genero === "femenino" ? "F" : "M"},${player.calificacion},${rol},${avg}\n`;
      });
    });
    navigator.clipboard.writeText(csv);
    toast.success("¡CSV copiado al portapapeles!");
  };

  const handleDownloadCSV = () => {
    let csv = "Equipo,Jugador,Género,Calificación,Rol,Promedio_Equipo\n";
    filteredTeams.forEach(team => {
      const tp = team.equipo_jugadores?.map(ej => ej.jugador)?.filter(Boolean) ?? [];
      const avg = getTeamAvg(team);
      tp.forEach(player => {
        const rol = team.equipo_jugadores?.find(ej => ej.jugador?.id === player.id)?.es_capitan ? "Capitán" : "Jugador";
        csv += `"${team.nombre}","${player.nombre}",${player.genero === "femenino" ? "F" : "M"},${player.calificacion},${rol},${avg}\n`;
      });
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.setAttribute('href', URL.createObjectURL(blob));
    link.setAttribute('download', 'equipos_torneo.csv');
    document.body.appendChild(link); link.click(); document.body.removeChild(link);
    toast.success("¡CSV descargado!");
  };

  const TeamNameHeader = ({ team, groupColor }) => {
    if (editingTeamId === team.id) {
      return (
        <div className="flex items-center gap-1 mt-2">
          <Input value={editingName} onChange={(e) => setEditingName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') handleSaveName(team.id); if (e.key === 'Escape') setEditingTeamId(null); }} className="h-7 text-sm font-bold" autoFocus />
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => handleSaveName(team.id)} disabled={renameTeamMutation.isPending}><Check className="w-4 h-4 text-green-600" /></Button>
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setEditingTeamId(null)}><X className="w-4 h-4 text-red-500" /></Button>
        </div>
      );
    }
    return (
      <div className="flex items-center gap-2 mt-2">
        <CardTitle className="text-xl font-bold text-gray-900">{team.nombre}</CardTitle>
        {canEditPreStart && (
          <Button size="icon" variant="ghost" className="h-6 w-6 opacity-50 hover:opacity-100" onClick={() => { setEditingTeamId(team.id); setEditingName(team.nombre); }}><Pencil className="w-3 h-3" /></Button>
        )}
      </div>
    );
  };

  const PlayerCard = ({ player, team }) => {
    const isCaptain = team.equipo_jugadores?.find(ej => ej.jugador?.id === player.id)?.es_capitan;
    const isWinner = winnerTeamId === team.id;
    return (
      <div className={`flex items-center justify-between p-3 rounded-lg border-2 transition-all ${isCaptain ? "bg-gradient-to-r from-amber-50 to-yellow-50 border-amber-300" : "bg-white border-gray-200"}`}>
        <div className="flex items-center gap-2">
          {isCaptain && <Crown className="w-5 h-5 text-amber-600" />}
          <span className={`font-semibold ${isCaptain ? 'text-amber-900' : 'text-gray-900'}`}>{player.nombre}</span>
          <Badge className={`text-xs ${player.genero === "femenino" ? "bg-pink-100 text-pink-800" : "bg-blue-100 text-blue-800"}`}>{player.genero === "femenino" ? "F" : "M"}</Badge>
          {isWinner && <Trophy className="w-4 h-4 text-yellow-500" />}
        </div>
        <div className="flex items-center gap-2">
          {isAdmin && !hideRatings && (
            <div className="flex items-center gap-1">
              {[...Array(player.calificacion || 0)].map((_, i) => <Star key={i} className="w-4 h-4 fill-yellow-400 text-yellow-400" />)}
            </div>
          )}
          {canEditPreStart && (
            <Button size="icon" variant="ghost" className="h-6 w-6 opacity-50 hover:opacity-100" title="Cambiar jugador" onClick={() => setSwapInfo({ teamId: team.id, playerId: player.id })}>
              <ArrowLeftRight className="w-3 h-3" />
            </Button>
          )}
        </div>
      </div>
    );
  };

  const renderCardGroup = (groupTeams, badgeClass, groupLabel) => (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      {groupTeams.map((team) => {
        const teamPlayers = team.equipo_jugadores?.map(ej => ej.jugador)?.filter(Boolean) ?? [];
        const isWinner = winnerTeamId === team.id;
        const headerClass = isWinner ? 'bg-gradient-to-br from-yellow-100 to-amber-100 border-yellow-200' : (groupLabel === 'B' ? 'bg-gradient-to-br from-purple-100 to-pink-100 border-purple-200' : 'bg-gradient-to-br from-sky-100 to-blue-100 border-sky-200');
        const cardClass = isWinner ? 'border-yellow-400 bg-gradient-to-br from-yellow-50 to-amber-50' : (groupLabel === 'B' ? 'border-purple-100' : 'border-sky-100');
        return (
          <Card key={team.id} className={`border-2 shadow-lg hover:shadow-xl transition-all ${cardClass}`}>
            <CardHeader className={`border-b-2 ${headerClass}`}>
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    {groupLabel && <Badge className={badgeClass}>Grupo {groupLabel}</Badge>}
                    {isWinner && <Trophy className="w-6 h-6 text-yellow-500" />}
                  </div>
                  <TeamNameHeader team={team} />
                  {isAdmin && !hideRatings && (
                    <div className="flex items-center gap-2 mt-2">
                      <Badge className={groupLabel === 'B' ? 'bg-purple-500 text-white' : 'bg-sky-500 text-white'}>
                        <TrendingUp className="w-3 h-3 mr-1" />Promedio: {getTeamAvg(team)}
                      </Badge>
                    </div>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-4">
              <div className="space-y-3">
                {teamPlayers.map((player) => <PlayerCard key={player.id} player={player} team={team} />)}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-4">
      <Card className="border-2 border-sky-100">
        <CardContent className="pt-6">
          <div className="flex flex-col gap-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-slate-400" />
              <Input placeholder="Buscar equipo o jugador..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="pl-9 text-sm" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex border-2 border-gray-300 rounded-lg overflow-hidden">
                <Button variant="ghost" size="sm" onClick={() => setViewMode("cards")} className={`rounded-none text-xs ${viewMode === "cards" ? "bg-sky-500 text-white hover:bg-sky-600 hover:text-white" : ""}`}><LayoutGrid className="w-4 h-4 mr-1" />Cards</Button>
                <Button variant="ghost" size="sm" onClick={() => setViewMode("table")} className={`rounded-none text-xs ${viewMode === "table" ? "bg-sky-500 text-white hover:bg-sky-600 hover:text-white" : ""}`}><Table2 className="w-4 h-4 mr-1" />Tabla</Button>
              </div>
              <div className="flex gap-2 flex-wrap">
                {isAdmin && (
                  <>
                    <Button variant="outline" size="sm" onClick={handleCopyToClipboard} className="text-xs"><Copy className="w-3 h-3 mr-1" />CSV</Button>
                    <Button variant="outline" size="sm" onClick={handleDownloadCSV} className="text-xs"><Download className="w-3 h-3 mr-1" />Descargar</Button>
                  </>
                )}
                {canEditPreStart && (
                  <>
                    <Button size="sm" onClick={() => window.location.href = createPageUrl(`OrganizeTeams?id=${tournament.id}`)} className="bg-slate-600 hover:bg-slate-700 text-xs"><Users className="w-3 h-3 mr-1" />Rearmar Manual</Button>
                    <Button size="sm" onClick={handleReorganize} disabled={isReorganizing} className="bg-gradient-to-r from-purple-500 to-pink-600 text-xs">
                      {isReorganizing ? <><div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin mr-1" />...</> : <><Sparkles className="w-3 h-3 mr-1" />Reorganizar IA</>}
                    </Button>
                    <Button size="sm" onClick={() => setShowAddTeam(true)} className="bg-green-600 hover:bg-green-700 text-xs"><PlusCircle className="w-3 h-3 mr-1" />Agregar Equipo</Button>
                  </>
                )}
              </div>
            </div>
            {searchTerm && <p className="text-xs text-slate-600">Mostrando {filteredTeams.length} de {teams.length} equipos</p>}
          </div>
        </CardContent>
      </Card>

      <div id="teams-display">
        {viewMode === "cards" ? (
          teamsByGroup.hasGroups ? (
            <div className="space-y-8">
              {teamsByGroup.grupoA.length > 0 && (
                <div>
                  <h2 className="text-2xl font-bold text-gray-900 mb-4 flex items-center gap-2"><span className="w-2 h-8 bg-sky-500 rounded"></span>Grupo A</h2>
                  {renderCardGroup(teamsByGroup.grupoA, 'bg-sky-600 text-white', 'A')}
                </div>
              )}
              {teamsByGroup.grupoB.length > 0 && (
                <div>
                  <h2 className="text-2xl font-bold text-gray-900 mb-4 flex items-center gap-2"><span className="w-2 h-8 bg-purple-500 rounded"></span>Grupo B</h2>
                  {renderCardGroup(teamsByGroup.grupoB, 'bg-purple-600 text-white', 'B')}
                </div>
              )}
            </div>
          ) : renderCardGroup(filteredTeams, null, null)
        ) : (
          <Card className="border-2 border-sky-100 shadow-lg">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-gradient-to-r from-sky-100 to-blue-100">
                      {teamsByGroup.hasGroups && <TableHead className="font-bold">Grupo</TableHead>}
                      <TableHead className="font-bold">Equipo</TableHead>
                      <TableHead className="font-bold">Jugador</TableHead>
                      <TableHead className="font-bold">Género</TableHead>
                      {isAdmin && !hideRatings && <TableHead className="font-bold">Calificación</TableHead>}
                      <TableHead className="font-bold">Rol</TableHead>
                      {isAdmin && !hideRatings && <TableHead className="font-bold">Promedio</TableHead>}
                      {canEditPreStart && <TableHead></TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredTeams.map((team) => {
                      const teamPlayers = team.equipo_jugadores?.map(ej => ej.jugador)?.filter(Boolean) ?? [];
                      const isWinner = winnerTeamId === team.id;
                      return teamPlayers.map((player, idx) => {
                        const isCaptain = team.equipo_jugadores?.find(ej => ej.jugador?.id === player.id)?.es_capitan;
                        return (
                          <TableRow key={`${team.id}-${player.id}`} className={`${idx === 0 ? "border-t-2 border-sky-200" : ""} ${isWinner ? 'bg-gradient-to-r from-yellow-50 to-amber-50' : ''}`}>
                            {teamsByGroup.hasGroups && idx === 0 && (
                              <TableCell rowSpan={teamPlayers.length} className="font-semibold">
                                <Badge className={team.grupo === 'A' ? 'bg-sky-600 text-white' : 'bg-purple-600 text-white'}>Grupo {team.grupo}</Badge>
                              </TableCell>
                            )}
                            {idx === 0 && (
                              <TableCell rowSpan={teamPlayers.length} className={`font-semibold ${isWinner ? 'bg-yellow-50' : 'bg-sky-50'}`}>
                                {editingTeamId === team.id ? (
                                  <div className="flex items-center gap-1">
                                    <Input value={editingName} onChange={(e) => setEditingName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') handleSaveName(team.id); if (e.key === 'Escape') setEditingTeamId(null); }} className="h-7 text-sm w-32" autoFocus />
                                    <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => handleSaveName(team.id)}><Check className="w-3 h-3 text-green-600" /></Button>
                                    <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => setEditingTeamId(null)}><X className="w-3 h-3 text-red-500" /></Button>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-2">
                                    {team.nombre}
                                    {isWinner && <Trophy className="w-5 h-5 text-yellow-500" />}
                                    {canEditPreStart && (
                                      <Button size="icon" variant="ghost" className="h-5 w-5 opacity-50 hover:opacity-100" onClick={() => { setEditingTeamId(team.id); setEditingName(team.nombre); }}><Pencil className="w-3 h-3" /></Button>
                                    )}
                                  </div>
                                )}
                              </TableCell>
                            )}
                            <TableCell className={isCaptain ? "font-semibold text-amber-900" : ""}>
                              <div className="flex items-center gap-2">{player.nombre}{isWinner && <Trophy className="w-4 h-4 text-yellow-500" />}</div>
                            </TableCell>
                            <TableCell>
                              <Badge className={`${player.genero === "femenino" ? "bg-pink-100 text-pink-800" : "bg-blue-100 text-blue-800"}`}>{player.genero === "femenino" ? "F" : "M"}</Badge>
                            </TableCell>
                            {isAdmin && !hideRatings && (
                              <TableCell>
                                <div className="flex gap-1">{[...Array(player.calificacion || 0)].map((_, i) => <Star key={i} className="w-4 h-4 fill-yellow-400 text-yellow-400" />)}</div>
                              </TableCell>
                            )}
                            <TableCell>
                              {isCaptain && <Badge className="bg-amber-500 text-white"><Crown className="w-3 h-3 mr-1" />Capitán</Badge>}
                            </TableCell>
                            {isAdmin && !hideRatings && idx === 0 && (
                              <TableCell rowSpan={teamPlayers.length} className={`font-bold text-sky-600 ${isWinner ? 'bg-yellow-50' : 'bg-sky-50'}`}>{getTeamAvg(team)}</TableCell>
                            )}
                            {canEditPreStart && (
                              <TableCell>
                                <Button size="icon" variant="ghost" className="h-6 w-6 opacity-50 hover:opacity-100" title="Cambiar jugador" onClick={() => setSwapInfo({ teamId: team.id, playerId: player.id })}>
                                  <ArrowLeftRight className="w-3 h-3" />
                                </Button>
                              </TableCell>
                            )}
                          </TableRow>
                        );
                      });
                    })}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      <Dialog open={!!swapInfo} onOpenChange={(open) => { if (!open) setSwapInfo(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Cambiar jugador</DialogTitle>
            <DialogDescription>Seleccioná el jugador que va a reemplazarlo. Solo se muestran los que no están en el torneo.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {nonParticipants.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-4">No hay jugadores disponibles fuera del torneo.</p>
            ) : nonParticipants.map(player => (
              <button key={player.id} onClick={() => handleSwapPlayer(player.id)} className="w-full flex items-center justify-between p-3 rounded-lg border hover:bg-sky-50 hover:border-sky-300 transition-colors text-left">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{player.nombre}</span>
                  <Badge className={`text-xs ${player.genero === "femenino" ? "bg-pink-100 text-pink-800" : "bg-blue-100 text-blue-800"}`}>{player.genero === "femenino" ? "F" : "M"}</Badge>
                </div>
                {isAdmin && !hideRatings && (
                  <div className="flex gap-0.5">{[...Array(player.calificacion || 0)].map((_, i) => <Star key={i} className="w-3 h-3 fill-yellow-400 text-yellow-400" />)}</div>
                )}
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showAddTeam} onOpenChange={(open) => { if (!open) { setShowAddTeam(false); setNewTeamPlayerIds([]); } }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Agregar equipo</DialogTitle>
            <DialogDescription>Seleccioná los jugadores para el nuevo equipo. El fixture se va a reconstruir con todos los equipos.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {nonParticipants.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-4">No hay jugadores disponibles para agregar.</p>
            ) : nonParticipants.map(player => {
              const selected = newTeamPlayerIds.includes(player.id);
              return (
                <button key={player.id} onClick={() => setNewTeamPlayerIds(prev => selected ? prev.filter(id => id !== player.id) : [...prev, player.id])} className={`w-full flex items-center gap-3 p-3 rounded-lg border transition-colors text-left ${selected ? 'bg-sky-50 border-sky-400' : 'hover:bg-sky-50 hover:border-sky-300'}`}>
                  <div className={`w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 ${selected ? 'bg-sky-500 border-sky-500' : 'border-gray-300'}`}>
                    {selected && <Check className="w-3 h-3 text-white" />}
                  </div>
                  <span className="font-medium">{player.nombre}</span>
                  <Badge className={`text-xs ${player.genero === "femenino" ? "bg-pink-100 text-pink-800" : "bg-blue-100 text-blue-800"}`}>{player.genero === "femenino" ? "F" : "M"}</Badge>
                </button>
              );
            })}
          </div>
          <div className="flex justify-between items-center pt-2 border-t">
            <span className="text-sm text-slate-500">{newTeamPlayerIds.length} seleccionados</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => { setShowAddTeam(false); setNewTeamPlayerIds([]); }}>Cancelar</Button>
              <Button size="sm" onClick={handleAddTeam} disabled={isAddingTeam || newTeamPlayerIds.length === 0} className="bg-green-600 hover:bg-green-700">
                {isAddingTeam ? "..." : "Agregar"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
