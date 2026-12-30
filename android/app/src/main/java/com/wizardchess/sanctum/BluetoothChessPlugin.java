package com.wizardchess.sanctum;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothServerSocket;
import android.bluetooth.BluetoothSocket;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Set;
import java.util.UUID;

@CapacitorPlugin(
    name = "BluetoothChess",
    permissions = {
        @Permission(strings = { Manifest.permission.BLUETOOTH_CONNECT }, alias = "connect"),
        @Permission(strings = { Manifest.permission.BLUETOOTH_SCAN }, alias = "scan"),
        @Permission(strings = { Manifest.permission.BLUETOOTH_ADVERTISE }, alias = "advertise"),
        @Permission(strings = { Manifest.permission.ACCESS_FINE_LOCATION }, alias = "location")
    }
)
public class BluetoothChessPlugin extends Plugin {
    private static final String SERVICE_NAME = "WizardChess3D";
    private static final UUID SERVICE_UUID =
        UUID.fromString("9f8e7d6c-5b4a-3210-9876-543210fedcba");

    private BluetoothServerSocket serverSocket;
    private BluetoothSocket activeSocket;
    private OutputStream outputStream;
    private Thread ioThread;
    private volatile boolean running = false;

    private boolean hasBluetoothConnectPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return ContextCompat.checkSelfPermission(
                getContext(),
                Manifest.permission.BLUETOOTH_CONNECT
            ) == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    @PluginMethod
    public void ensurePermissions(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !hasBluetoothConnectPermission()) {
            requestPermissionForAliases(new String[]{ "connect", "scan", "advertise" }, call, "permissionsCallback");
            return;
        }
        JSObject ret = new JSObject();
        ret.put("granted", true);
        call.resolve(ret);
    }

    @PermissionCallback
    private void permissionsCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", hasBluetoothConnectPermission());
        call.resolve(ret);
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void listPairedDevices(PluginCall call) {
        BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
        if (adapter == null) {
            call.reject("Bluetooth hardware is not available on this device.");
            return;
        }
        if (!adapter.isEnabled()) {
            call.reject("Please turn on Bluetooth in Android Settings.");
            return;
        }
        if (!hasBluetoothConnectPermission()) {
            requestPermissionForAliases(new String[]{ "connect", "scan" }, call, "listPairedDevicesAfterPerm");
            return;
        }
        resolvePairedList(adapter, call);
    }

    @SuppressLint("MissingPermission")
    @PermissionCallback
    private void listPairedDevicesAfterPerm(PluginCall call) {
        if (!hasBluetoothConnectPermission()) {
            call.reject("Bluetooth permission was denied.");
            return;
        }
        BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
        if (adapter == null || !adapter.isEnabled()) {
            call.reject("Bluetooth is unavailable or turned off.");
            return;
        }
        resolvePairedList(adapter, call);
    }

    @SuppressLint("MissingPermission")
    private void resolvePairedList(BluetoothAdapter adapter, PluginCall call) {
        JSArray devices = new JSArray();
        Set<BluetoothDevice> bonded = adapter.getBondedDevices();
        if (bonded != null) {
            for (BluetoothDevice d : bonded) {
                JSObject item = new JSObject();
                item.put("name", d.getName() != null ? d.getName() : "Unknown Device");
                item.put("address", d.getAddress());
                devices.put(item);
            }
        }
        JSObject ret = new JSObject();
        ret.put("devices", devices);
        call.resolve(ret);
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void hostGame(PluginCall call) {
        BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
        if (adapter == null || !adapter.isEnabled()) {
            call.reject("Turn on Bluetooth before hosting a match.");
            return;
        }
        if (!hasBluetoothConnectPermission()) {
            call.reject("Grant Bluetooth permission first.");
            return;
        }
        cleanupSockets();
        running = true;

        new Thread(() -> {
            try {
                serverSocket = adapter.listenUsingRfcommWithServiceRecord(SERVICE_NAME, SERVICE_UUID);
                JSObject waiting = new JSObject();
                waiting.put("status", "listening");
                notifyListeners("bluetoothStatus", waiting);

                BluetoothSocket socket = serverSocket.accept();
                if (serverSocket != null) {
                    try { serverSocket.close(); } catch (IOException ignored) {}
                    serverSocket = null;
                }
                if (socket != null) {
                    attachSocket(socket, "host");
                }
            } catch (IOException e) {
                if (running) {
                    JSObject err = new JSObject();
                    err.put("status", "error");
                    err.put("message", e.getMessage());
                    notifyListeners("bluetoothStatus", err);
                }
            }
        }).start();

        JSObject ret = new JSObject();
        ret.put("listening", true);
        call.resolve(ret);
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void connectToDevice(PluginCall call) {
        String address = call.getString("address");
        if (address == null || address.isEmpty()) {
            call.reject("Device MAC address is required.");
            return;
        }
        BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
        if (adapter == null || !adapter.isEnabled()) {
            call.reject("Turn on Bluetooth before connecting.");
            return;
        }
        if (!hasBluetoothConnectPermission()) {
            call.reject("Grant Bluetooth permission first.");
            return;
        }
        cleanupSockets();
        running = true;

        new Thread(() -> {
            try {
                adapter.cancelDiscovery();
                BluetoothDevice device = adapter.getRemoteDevice(address);
                BluetoothSocket socket = device.createRfcommSocketToServiceRecord(SERVICE_UUID);
                socket.connect();
                attachSocket(socket, "guest");
                JSObject ret = new JSObject();
                ret.put("connected", true);
                ret.put("deviceName", device.getName() != null ? device.getName() : address);
                call.resolve(ret);
            } catch (Exception e) {
                cleanupSockets();
                call.reject("Could not connect to peer: " + e.getMessage());
            }
        }).start();
    }

    private void attachSocket(BluetoothSocket socket, String role) throws IOException {
        activeSocket = socket;
        outputStream = socket.getOutputStream();
        JSObject connected = new JSObject();
        connected.put("status", "connected");
        connected.put("role", role);
        notifyListeners("bluetoothStatus", connected);

        ioThread = new Thread(() -> {
            try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8)
            )) {
                String line;
                while (running && (line = reader.readLine()) != null) {
                    JSObject evt = new JSObject();
                    evt.put("payload", line);
                    notifyListeners("bluetoothMessage", evt);
                }
            } catch (IOException ignored) {
            } finally {
                if (running) {
                    JSObject disc = new JSObject();
                    disc.put("status", "disconnected");
                    notifyListeners("bluetoothStatus", disc);
                }
                cleanupSockets();
            }
        });
        ioThread.start();
    }

    @PluginMethod
    public void sendMessage(PluginCall call) {
        String payload = call.getString("payload");
        if (payload == null || outputStream == null) {
            call.reject("Bluetooth peer is not connected.");
            return;
        }
        try {
            byte[] bytes = (payload + "\n").getBytes(StandardCharsets.UTF_8);
            outputStream.write(bytes);
            outputStream.flush();
            JSObject ret = new JSObject();
            ret.put("sent", true);
            call.resolve(ret);
        } catch (IOException e) {
            call.reject("Failed sending Bluetooth message: " + e.getMessage());
        }
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        cleanupSockets();
        JSObject ret = new JSObject();
        ret.put("disconnected", true);
        call.resolve(ret);
    }

    private void cleanupSockets() {
        running = false;
        try { if (serverSocket != null) serverSocket.close(); } catch (IOException ignored) {}
        try { if (activeSocket != null) activeSocket.close(); } catch (IOException ignored) {}
        serverSocket = null;
        activeSocket = null;
        outputStream = null;
    }

    @Override
    protected void handleOnDestroy() {
        cleanupSockets();
        super.handleOnDestroy();
    }
}
