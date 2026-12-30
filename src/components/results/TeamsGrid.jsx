import React, { useState, useMemo } from "react";
import { useAuth } from "@/lib/AuthContext";
import { equipos as equiposApi, partidos as partidosApi, torneoJugadores } from "@/api/db";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createPageUrl } from "@/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Crown, Star, TrendingUp, LayoutGrid, Table2, Download, Copy, Sparkles, Trophy, Search, Users } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";

export default function TeamsGrid({ teams, allPlayers, tournament, tournamentId, winnerTeamId }) {
  const [viewMode, setViewMode] = useState("table");
  const [isReorganizing, setIsReorganizing] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();

  const filteredTeams = useMemo(() => {
    if (!searchTerm) return teams;
    
    return teams.filter(team => {
      // Buscar por nombre de equipo
      if (team.nombre.toLowerCase().includes(searchTerm.toLowerCase())) {
        return true;
      }
      
      // Buscar por nombre de jugadores
      const teamPlayers = team.equipo_jugadores?.map(ej => ej.jugador)?.filter(Boolean) ?? [];

      return teamPlayers.some(player =>
        player.nombre.toLowerCase().includes(searchTerm.toLowerCase())
      );
    });
  }, [teams, allPlayers, searchTerm]);

  const teamsByGroup = useMemo(() => {
    const grupoA = filteredTeams.filter(t => t.grupo === 'A');
    const grupoB = filteredTeams.filter(t => t.grupo === 'B');
    const sinGrupo = filteredTeams.filter(t => !t.grupo);
    
    return { grupoA, grupoB, sinGrupo, hasGroups: grupoA.length > 0 || grupoB.length > 0 };
  }, [filteredTeams]);

  const handleReorganize = async () => {
    setIsReorganizing(true);

    const previousCaptains = teams.map(team => team.equipo_jugadores?.find(ej => ej.es_capitan)?.jugador?.id).filter(Boolean);

    // Get current participants, delete teams and matches
    const participantes = await torneoJugadores.byTorneo(tournamentId);
    await equiposApi.deleteByTorneo(tournamentId);
    await partidosApi.deleteByTorneo(tournamentId);

    const selectedPlayers = participantes;
    const numTeams = Math.floor(selectedPlayers.length / tournament.jugadores_por_equipo);

    // Algorithmic team balancing
    const effectiveRating = (p) => p.genero === 'masculino' ? p.calificacion + 0.5 : p.calificacion;
    const teamsArr = previousCaptains.slice(0, numTeams).map((captainId, i) => ({
      numero: i + 1,
      capitan_id: captainId,
      jugadores_ids: [captainId],
      totalRating: effectiveRating(selectedPlayers.find(p => p.id === captainId) || { calificacion: 3, genero: 'masculino' }),
    }));

    const remaining = selectedPlayers
      .filter(p => !previousCaptains.includes(p.id))
      .sort((a, b) => effectiveRating(b) - effectiveRating(a));
    const women = remaining.filter(p => p.genero === 'femenino');
    const men = remaining.filter(p => p.genero !== 'femenino');
    const addToWeakest = (player) => {
      const weakest = teamsArr.reduce((a, b) => a.totalRating <= b.totalRating ? a : b);
      weakest.jugadores_ids.push(player.id);
      weakest.totalRating += effectiveRating(player);
    };
    women.forEach(addToWeakest);
    men.forEach(addToWeakest);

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

    const createdTeams = [];
    for (const [index, t] of teamsArr.entries()) {
      const animal = animales[index] || { animal: "Guerreros", origen: "TLV" };
      const equipo = await equiposApi.create({
        torneo_id: tournamentId,
        nombre: `Equipo ${t.numero} - ${animal.animal} de ${animal.origen}`,
        numero: t.numero,
        grupo: null,
      });
      for (const jugadorId of t.jugadores_ids) {
        await equiposApi.addJugador(equipo.id, jugadorId, jugadorId === t.capitan_id);
      }
      createdTeams.push({ ...equipo, jugadores_ids: t.jugadores_ids, capitan_id: t.capitan_id });
    }

    const startTime = new Date(tournament.fecha);
    const duracion = tournament.duracion_partido_min || 30;

    if (tournament.formato === 'todos_contra_todos') {
      const pairings = [];
      for (let i = 0; i < createdTeams.length; i++) {
        for (let j = i + 1; j < createdTeams.length; j++) {
          pairings.push({ team1: createdTeams[i], team2: createdTeams[j] });
        }
      }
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

    queryClient.invalidateQueries({ queryKey: ['teams', tournamentId] });
    queryClient.invalidateQueries({ queryKey: ['matches', tournamentId] });

    setIsReorganizing(false);
    toast.success("¡Equipos reorganizados exitosamente!");
  };

  const getTeamAvg = (team) => {
    const players = team.equipo_jugadores?.map(ej => ej.jugador)?.filter(Boolean) ?? [];
    if (!players.length) return "0.0";
    return (players.reduce((s, p) => s + (p.calificacion || 0), 0) / players.length).toFixed(1);
  };

  const handleCopyToClipboard = () => {
    let csv = "Equipo,Jugador,Género,Calificación,Rol,Promedio_Equipo\n";

    filteredTeams.forEach(team => {
      const teamPlayers = team.equipo_jugadores?.map(ej => ej.jugador)?.filter(Boolean) ?? [];
      const avg = getTeamAvg(team);

      teamPlayers.forEach(player => {
        const isCaptain = team.equipo_jugadores?.find(ej => ej.jugador?.id === player.id)?.es_capitan ? "Capitán" : "Jugador";
        const genero = player.genero === "femenino" ? "F" : "M";
        csv += `"${team.nombre}","${player.nombre}",${genero},${player.calificacion},${isCaptain},${avg}\n`;
      });
    });

    navigator.clipboard.writeText(csv);
    toast.success("¡CSV copiado al portapapeles!");
  };

  const handleDownloadCSV = () => {
    let csv = "Equipo,Jugador,Género,Calificación,Rol,Promedio_Equipo\n";

    filteredTeams.forEach(team => {
      const teamPlayers = team.equipo_jugadores?.map(ej => ej.jugador)?.filter(Boolean) ?? [];
      const avg = getTeamAvg(team);

      teamPlayers.forEach(player => {
        const isCaptain = team.equipo_jugadores?.find(ej => ej.jugador?.id === player.id)?.es_capitan ? "Capitán" : "Jugador";
        const genero = player.genero === "femenino" ? "F" : "M";
        csv += `"${team.nombre}","${player.nombre}",${genero},${player.calificacion},${isCaptain},${avg}\n`;
      });
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', 'equipos_torneo.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("¡CSV descargado!");
  };

  return (
    <div className="space-y-4">
      <Card className="border-2 border-sky-100">
        <CardContent className="pt-6">
          <div className="flex flex-col gap-4">
            {/* Search Bar */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-slate-400" />
              <Input
                placeholder="Buscar equipo o jugador..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 text-sm"
              />
            </div>

            {/* Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-2">
                <div className="flex border-2 border-gray-300 rounded-lg overflow-hidden">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setViewMode("cards")}
                    className={`rounded-none text-xs ${viewMode === "cards" ? "bg-sky-500 text-white hover:bg-sky-600 hover:text-white" : ""}`}
                  >
                    <LayoutGrid className="w-4 h-4 mr-1" />
                    Cards
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setViewMode("table")}
                    className={`rounded-none text-xs ${viewMode === "table" ? "bg-sky-500 text-white hover:bg-sky-600 hover:text-white" : ""}`}
                  >
                    <Table2 className="w-4 h-4 mr-1" />
                    Tabla
                  </Button>
                </div>
              </div>

              <div className="flex gap-2 flex-wrap">
                {isAdmin && (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleCopyToClipboard}
                      className="text-xs"
                    >
                      <Copy className="w-3 h-3 mr-1" />
                      CSV
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleDownloadCSV}
                      className="text-xs"
                    >
                      <Download className="w-3 h-3 mr-1" />
                      Descargar
                    </Button>
                  </>
                )}
                {tournament?.estado === 'equipos_armados' && isAdmin && (
                  <>
                    <Button
                      size="sm"
                      onClick={() => window.location.href = createPageUrl(`OrganizeTeams?id=${tournament.id}`)}
                      className="bg-slate-600 hover:bg-slate-700 text-xs"
                    >
                      <Users className="w-3 h-3 mr-1" />
                      Rearmar Manual
                    </Button>
                    <Button
                      size="sm"
                      onClick={handleReorganize}
                      disabled={isReorganizing}
                      className="bg-gradient-to-r from-purple-500 to-pink-600 text-xs"
                    >
                      {isReorganizing ? (
                        <>
                          <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin mr-1" />
                          ...
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3 h-3 mr-1" />
                          Reorganizar IA
                        </>
                      )}
                    </Button>
                  </>
                )}
              </div>
            </div>

            {searchTerm && (
              <p className="text-xs text-slate-600">
                Mostrando {filteredTeams.length} de {teams.length} equipos
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <div id="teams-display">
        {viewMode === "cards" ? (
          teamsByGroup.hasGroups ? (
            <div className="space-y-8">
              {teamsByGroup.grupoA.length > 0 && (
                <div>
                  <h2 className="text-2xl font-bold text-gray-900 mb-4 flex items-center gap-2">
                    <span className="w-2 h-8 bg-sky-500 rounded"></span>
                    Grupo A
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {teamsByGroup.grupoA.map((team) => {
                      const teamPlayers = team.equipo_jugadores?.map(ej => ej.jugador)?.filter(Boolean) ?? [];
                      const isWinner = winnerTeamId === team.id;

                      return (
                        <Card key={team.id} className={`border-2 shadow-lg hover:shadow-xl transition-all ${isWinner ? 'border-yellow-400 bg-gradient-to-br from-yellow-50 to-amber-50' : 'border-sky-100'}`}>
                          <CardHeader className={`border-b-2 ${isWinner ? 'bg-gradient-to-br from-yellow-100 to-amber-100 border-yellow-200' : 'bg-gradient-to-br from-sky-100 to-blue-100 border-sky-200'}`}>
                            <div className="flex items-start justify-between">
                              <div className="flex-1">
                                <div className="flex items-center gap-2">
                                  <Badge className="bg-sky-600 text-white">Grupo A</Badge>
                                  {isWinner && <Trophy className="w-6 h-6 text-yellow-500" />}
                                </div>
                                <CardTitle className="text-xl font-bold text-gray-900 mt-2">
                                  {team.nombre}
                                </CardTitle>
                                {isAdmin && (
                                  <div className="flex items-center gap-2 mt-2">
                                    <Badge className="bg-sky-500 text-white">
                                      <TrendingUp className="w-3 h-3 mr-1" />
                                      Promedio: {getTeamAvg(team)}
                                    </Badge>
                                  </div>
                                )}
                              </div>
                            </div>
                          </CardHeader>
                          <CardContent className="pt-4">
                            <div className="space-y-3">
                              {teamPlayers.map((player) => {
                                const isCaptain = team.equipo_jugadores?.find(ej => ej.jugador?.id === player.id)?.es_capitan;
                                return (
                                  <div
                                    key={player.id}
                                    className={`flex items-center justify-between p-3 rounded-lg border-2 transition-all ${
                                      isCaptain
                                        ? "bg-gradient-to-r from-amber-50 to-yellow-50 border-amber-300"
                                        : "bg-white border-gray-200"
                                    }`}
                                  >
                                    <div className="flex items-center gap-2">
                                      {isCaptain && <Crown className="w-5 h-5 text-amber-600" />}
                                      <span className={`font-semibold ${isCaptain ? 'text-amber-900' : 'text-gray-900'}`}>
                                        {player.nombre}
                                      </span>
                                      <Badge className={`text-xs ${player.genero === "femenino" ? "bg-pink-100 text-pink-800" : "bg-blue-100 text-blue-800"}`}>
                                        {player.genero === "femenino" ? "F" : "M"}
                                      </Badge>
                                      {isWinner && <Trophy className="w-4 h-4 text-yellow-500" />}
                                    </div>
                                    {isAdmin && (
                                      <div className="flex items-center gap-1">
                                        {[...Array(player.calificacion)].map((_, i) => (
                                          <Star key={i} className="w-4 h-4 fill-yellow-400 text-yellow-400" />
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                </div>
              )}

              {teamsByGroup.grupoB.length > 0 && (
                <div>
                  <h2 className="text-2xl font-bold text-gray-900 mb-4 flex items-center gap-2">
                    <span className="w-2 h-8 bg-purple-500 rounded"></span>
                    Grupo B
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {teamsByGroup.grupoB.map((team) => {
                      const teamPlayers = team.equipo_jugadores?.map(ej => ej.jugador)?.filter(Boolean) ?? [];
                      const isWinner = winnerTeamId === team.id;

                      return (
                        <Card key={team.id} className={`border-2 shadow-lg hover:shadow-xl transition-all ${isWinner ? 'border-yellow-400 bg-gradient-to-br from-yellow-50 to-amber-50' : 'border-purple-100'}`}>
                          <CardHeader className={`border-b-2 ${isWinner ? 'bg-gradient-to-br from-yellow-100 to-amber-100 border-yellow-200' : 'bg-gradient-to-br from-purple-100 to-pink-100 border-purple-200'}`}>
                            <div className="flex items-start justify-between">
                              <div className="flex-1">
                                <div className="flex items-center gap-2">
                                  <Badge className="bg-purple-600 text-white">Grupo B</Badge>
                                  {isWinner && <Trophy className="w-6 h-6 text-yellow-500" />}
                                </div>
                                <CardTitle className="text-xl font-bold text-gray-900 mt-2">
                                  {team.nombre}
                                </CardTitle>
                                {isAdmin && (
                                  <div className="flex items-center gap-2 mt-2">
                                    <Badge className="bg-purple-500 text-white">
                                      <TrendingUp className="w-3 h-3 mr-1" />
                                      Promedio: {getTeamAvg(team)}
                                    </Badge>
                                  </div>
                                )}
                              </div>
                            </div>
                          </CardHeader>
                          <CardContent className="pt-4">
                            <div className="space-y-3">
                              {teamPlayers.map((player) => {
                                const isCaptain = team.equipo_jugadores?.find(ej => ej.jugador?.id === player.id)?.es_capitan;
                                return (
                                  <div
                                    key={player.id}
                                    className={`flex items-center justify-between p-3 rounded-lg border-2 transition-all ${
                                      isCaptain
                                        ? "bg-gradient-to-r from-amber-50 to-yellow-50 border-amber-300"
                                        : "bg-white border-gray-200"
                                    }`}
                                  >
                                    <div className="flex items-center gap-2">
                                      {isCaptain && <Crown className="w-5 h-5 text-amber-600" />}
                                      <span className={`font-semibold ${isCaptain ? 'text-amber-900' : 'text-gray-900'}`}>
                                        {player.nombre}
                                      </span>
                                      <Badge className={`text-xs ${player.genero === "femenino" ? "bg-pink-100 text-pink-800" : "bg-blue-100 text-blue-800"}`}>
                                        {player.genero === "femenino" ? "F" : "M"}
                                      </Badge>
                                      {isWinner && <Trophy className="w-4 h-4 text-yellow-500" />}
                                    </div>
                                    {isAdmin && (
                                      <div className="flex items-center gap-1">
                                        {[...Array(player.calificacion)].map((_, i) => (
                                          <Star key={i} className="w-4 h-4 fill-yellow-400 text-yellow-400" />
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {filteredTeams.map((team) => {
              const teamPlayers = team.equipo_jugadores?.map(ej => ej.jugador)?.filter(Boolean) ?? [];
              const isWinner = winnerTeamId === team.id;

              return (
                <Card key={team.id} className={`border-2 shadow-lg hover:shadow-xl transition-all ${isWinner ? 'border-yellow-400 bg-gradient-to-br from-yellow-50 to-amber-50' : 'border-sky-100'}`}>
                  <CardHeader className={`border-b-2 ${isWinner ? 'bg-gradient-to-br from-yellow-100 to-amber-100 border-yellow-200' : 'bg-gradient-to-br from-sky-100 to-blue-100 border-sky-200'}`}>
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <CardTitle className="text-xl font-bold text-gray-900">
                            {team.nombre}
                          </CardTitle>
                          {isWinner && <Trophy className="w-6 h-6 text-yellow-500" />}
                        </div>
                        {isAdmin && (
                          <div className="flex items-center gap-2 mt-2">
                            <Badge className="bg-sky-500 text-white">
                              <TrendingUp className="w-3 h-3 mr-1" />
                              Promedio: {getTeamAvg(team)}
                            </Badge>
                          </div>
                        )}
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="pt-4">
                    <div className="space-y-3">
                      {teamPlayers.map((player) => {
                        const isCaptain = team.equipo_jugadores?.find(ej => ej.jugador?.id === player.id)?.es_capitan;
                        return (
                          <div
                            key={player.id}
                            className={`flex items-center justify-between p-3 rounded-lg border-2 transition-all ${
                              isCaptain
                                ? "bg-gradient-to-r from-amber-50 to-yellow-50 border-amber-300"
                                : "bg-white border-gray-200"
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              {isCaptain && <Crown className="w-5 h-5 text-amber-600" />}
                              <span className={`font-semibold ${isCaptain ? 'text-amber-900' : 'text-gray-900'}`}>
                                {player.nombre}
                              </span>
                              <Badge className={`text-xs ${player.genero === "femenino" ? "bg-pink-100 text-pink-800" : "bg-blue-100 text-blue-800"}`}>
                                {player.genero === "femenino" ? "F" : "M"}
                              </Badge>
                              {isWinner && <Trophy className="w-4 h-4 text-yellow-500" />}
                            </div>
                            {isAdmin && (
                              <div className="flex items-center gap-1">
                                {[...Array(player.calificacion)].map((_, i) => (
                                  <Star key={i} className="w-4 h-4 fill-yellow-400 text-yellow-400" />
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
          )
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
                      {isAdmin && <TableHead className="font-bold">Calificación</TableHead>}
                      <TableHead className="font-bold">Rol</TableHead>
                      {isAdmin && <TableHead className="font-bold">Promedio</TableHead>}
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
                                <Badge className={team.grupo === 'A' ? 'bg-sky-600 text-white' : 'bg-purple-600 text-white'}>
                                  Grupo {team.grupo}
                                </Badge>
                              </TableCell>
                            )}
                            {idx === 0 && (
                              <TableCell rowSpan={teamPlayers.length} className={`font-semibold ${isWinner ? 'bg-yellow-50' : 'bg-sky-50'}`}>
                                <div className="flex items-center gap-2">
                                  {team.nombre}
                                  {isWinner && <Trophy className="w-5 h-5 text-yellow-500" />}
                                </div>
                              </TableCell>
                            )}
                            <TableCell className={isCaptain ? "font-semibold text-amber-900" : ""}>
                              <div className="flex items-center gap-2">
                                {player.nombre}
                                {isWinner && <Trophy className="w-4 h-4 text-yellow-500" />}
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge className={`${player.genero === "femenino" ? "bg-pink-100 text-pink-800" : "bg-blue-100 text-blue-800"}`}>
                                {player.genero === "femenino" ? "F" : "M"}
                              </Badge>
                            </TableCell>
                            {isAdmin && (
                              <TableCell>
                                <div className="flex gap-1">
                                  {[...Array(player.calificacion)].map((_, i) => (
                                    <Star key={i} className="w-4 h-4 fill-yellow-400 text-yellow-400" />
                                  ))}
                                </div>
                              </TableCell>
                            )}
                            <TableCell>
                              {isCaptain && (
                                <Badge className="bg-amber-500 text-white">
                                  <Crown className="w-3 h-3 mr-1" />
                                  Capitán
                                </Badge>
                              )}
                            </TableCell>
                            {isAdmin && idx === 0 && (
                              <TableCell rowSpan={teamPlayers.length} className={`font-bold text-sky-600 ${isWinner ? 'bg-yellow-50' : 'bg-sky-50'}`}>
                                {getTeamAvg(team)}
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
    </div>
  );
}