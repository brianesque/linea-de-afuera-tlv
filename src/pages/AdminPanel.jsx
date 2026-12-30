import React, { useState } from "react";
import { usuarios } from "@/api/db";
import { useAuth } from "@/lib/AuthContext";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Shield, UserPlus, Users, Crown } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

export default function AdminPanel() {
  const { user } = useAuth();
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [newNombre, setNewNombre] = useState("");
  const [newPin, setNewPin] = useState("");
  const [newEsAdmin, setNewEsAdmin] = useState(false);
  const queryClient = useQueryClient();

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['users'],
    queryFn: usuarios.list,
  });

  const updateUserMutation = useMutation({
    mutationFn: ({ id, data }) => usuarios.update(id, data, user?.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success("Rol actualizado correctamente");
    },
  });

  const createUserMutation = useMutation({
    mutationFn: (userData) => usuarios.create(userData, user?.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success("Usuario creado correctamente");
      setShowCreateDialog(false);
      setNewNombre("");
      setNewPin("");
      setNewEsAdmin(false);
    },
    onError: (err) => {
      toast.error("Error al crear usuario: " + (err.message || "nombre ya existe"));
    },
  });

  const handleToggleAdmin = (user) => {
    updateUserMutation.mutate({
      id: user.id,
      data: { es_admin: !user.es_admin }
    });
  };

  const handleCreate = (e) => {
    e.preventDefault();
    if (!newNombre.trim() || !newPin.trim()) {
      toast.error("El nombre y el PIN son obligatorios");
      return;
    }
    createUserMutation.mutate({ nombre: newNombre.trim(), pin: newPin.trim(), es_admin: newEsAdmin });
  };

  return (
    <div className="min-h-screen p-4 md:p-8">
      <div className="max-w-5xl mx-auto">
        <div className="mb-8">
          <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-2 flex items-center gap-3">
            <Shield className="w-8 h-8 text-purple-600" />
            Panel de Administración
          </h1>
          <p className="text-gray-600">
            Gestiona usuarios y permisos de administrador
          </p>
        </div>

        <Card className="mb-6 border-2 border-purple-100 shadow-lg">
          <CardHeader className="bg-gradient-to-r from-purple-100 to-pink-100">
            <CardTitle className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-purple-600" />
                Usuarios Registrados
              </div>
              <Button
                onClick={() => setShowCreateDialog(true)}
                className="bg-gradient-to-r from-purple-500 to-pink-600"
              >
                <UserPlus className="w-4 h-4 mr-2" />
                Crear Usuario
              </Button>
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-6">
            {isLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-20 bg-gray-100 rounded-lg animate-pulse" />
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                {users.map((user) => (
                  <Card key={user.id} className="border-2 border-sky-100">
                    <CardContent className="pt-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 bg-gradient-to-br from-sky-500 to-blue-600 rounded-full flex items-center justify-center text-white font-bold text-lg">
                            {user.nombre?.[0]?.toUpperCase()}
                          </div>
                          <div>
                            <p className="font-semibold text-gray-900">{user.nombre}</p>
                            <div className="flex items-center gap-2 mt-1">
                              <Badge className={user.es_admin ? "bg-purple-100 text-purple-800" : "bg-gray-100 text-gray-800"}>
                                {user.es_admin ? (
                                  <>
                                    <Crown className="w-3 h-3 mr-1" />
                                    Administrador
                                  </>
                                ) : (
                                  "Usuario"
                                )}
                              </Badge>
                              <span className="text-xs text-gray-500">
                                Registrado: {new Date(user.created_at).toLocaleDateString()}
                              </span>
                            </div>
                          </div>
                        </div>
                        <Button
                          variant={user.es_admin ? "destructive" : "default"}
                          onClick={() => handleToggleAdmin(user)}
                          className={user.es_admin ? "" : "bg-gradient-to-r from-purple-500 to-pink-600"}
                        >
                          {user.es_admin ? "Remover Admin" : "Hacer Admin"}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Crear Usuario</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleCreate}>
              <div className="space-y-4 py-4">
                <div>
                  <Label htmlFor="new-nombre">Nombre</Label>
                  <Input
                    id="new-nombre"
                    value={newNombre}
                    onChange={(e) => setNewNombre(e.target.value)}
                    placeholder="Nombre del usuario"
                    className="mt-1"
                    autoComplete="off"
                  />
                </div>
                <div>
                  <Label htmlFor="new-pin">Contraseña</Label>
                  <Input
                    id="new-pin"
                    type="password"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    placeholder="Contraseña de acceso"
                    className="mt-1"
                    autoComplete="new-password"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="new-es-admin"
                    type="checkbox"
                    checked={newEsAdmin}
                    onChange={(e) => setNewEsAdmin(e.target.checked)}
                    className="w-4 h-4"
                  />
                  <Label htmlFor="new-es-admin">Administrador</Label>
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setShowCreateDialog(false)}>
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  className="bg-gradient-to-r from-purple-500 to-pink-600"
                  disabled={createUserMutation.isPending}
                >
                  {createUserMutation.isPending ? "Creando..." : "Crear Usuario"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
