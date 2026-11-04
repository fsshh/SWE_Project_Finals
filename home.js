var home_button = document.getElementById("bottom_bar").children[0];
var profile_button = document.getElementById("bottom_bar").children[1];
var addFile_button = document.getElementById("bottom_bar").children[2];
var settings_button = document.getElementById("bottom_bar").children[3];
var logout_button = document.getElementById("bottom_bar").children[4];

var home_section = document.getElementById("home_container");
var profile_section = document.getElementById("profile_container");
var addFile_section = document.getElementById("addFile_container");
var settings_section = document.getElementById("settings_container");

home_section.style.display = "block";
profile_section.style.display = "none";
addFile_section.style.display = "none";
settings_section.style.display = "none";


home_button.addEventListener("click", function() {
    home_section.style.display = "block";
    profile_section.style.display = "none";
    addFile_section.style.display = "none";
    settings_section.style.display = "none";
});

profile_button.addEventListener("click", function() {
    profile_section.style.display = "block";
    home_section.style.display = "none";
    addFile_section.style.display = "none";
    settings_section.style.display = "none";
});

addFile_button.addEventListener("click", function() {
    addFile_section.style.display = "block";
    home_section.style.display = "none";
    profile_section.style.display = "none";
    settings_section.style.display = "none";
});

settings_button.addEventListener("click", function() {
    settings_section.style.display = "block";
    home_section.style.display = "none";
    profile_section.style.display = "none";
    addFile_section.style.display = "none";
});

logout_button.addEventListener("click", function() {
    fetch("/api/logout", { method: "POST" }).finally(function() {
        window.location.href = "login_register.html";
    });
});

async function apiRequest(url, options) {
    var response = await fetch(url, options || {});
    var body = await response.json().catch(function() { return {}; });
    if (!response.ok) {
        if (response.status === 401) window.location.href = "login_register.html";
        throw new Error(body.error || "Request failed (HTTP " + response.status + ").");
    }
    return body;
}

function fullName(user) {
    return [user.first_name, user.last_name].filter(Boolean).join(" ") || user.username;
}

async function loadProfile() {
    try {
        var profile = await apiRequest("/api/me");
        document.getElementById("profile_name").textContent = fullName(profile.user);
        document.getElementById("profile_bio").textContent = "@" + profile.user.username;
        await loadFriends();
    } catch (error) {
        document.getElementById("friend_status").textContent = error.message;
    }
}

async function loadFriends() {
    var result = await apiRequest("/api/friends");
    var list = document.getElementById("friends_ulists");
    list.replaceChildren();
    document.getElementById("friends_count").textContent = result.friends.length + (result.friends.length === 1 ? " friend" : " friends");

    if (!result.friends.length) {
        var empty = document.createElement("li");
        empty.textContent = "No friends yet. Search by username to add someone.";
        list.appendChild(empty);
        return;
    }

    result.friends.forEach(function(friend) {
        var item = document.createElement("li");
        var identity = document.createElement("div");
        identity.className = "friend_user_identity";
        var name = document.createElement("strong");
        name.textContent = fullName(friend);
        var username = document.createElement("small");
        username.textContent = "@" + friend.username;
        identity.append(name, username);

        var remove = document.createElement("button");
        remove.type = "button";
        remove.className = "remove_friend_button";
        remove.textContent = "Remove";
        remove.setAttribute("aria-label", "Remove " + friend.username + " from friends");
        remove.addEventListener("click", async function() {
            remove.disabled = true;
            try {
                await apiRequest("/api/friends/" + encodeURIComponent(friend.id), { method: "DELETE" });
                await loadFriends();
            } catch (error) {
                document.getElementById("friend_status").textContent = error.message;
                remove.disabled = false;
            }
        });
        item.append(identity, remove);
        list.appendChild(item);
    });
}

var addFriendForm = document.getElementById("add_friend_form");
addFriendForm.addEventListener("submit", async function(event) {
    event.preventDefault();
    var username = document.getElementById("friend_username").value.trim();
    var status = document.getElementById("friend_status");
    var resultsList = document.getElementById("friend_search_results");
    status.textContent = "Searching…";
    resultsList.replaceChildren();

    try {
        var search = await apiRequest("/api/users?query=" + encodeURIComponent(username));
        if (!search.users.length) {
            status.textContent = "No matching users found.";
            return;
        }
        status.textContent = "Select a user to add:";
        search.users.forEach(function(user) {
            var item = document.createElement("li");
            var identity = document.createElement("div");
            identity.className = "friend_user_identity";
            var name = document.createElement("strong");
            name.textContent = fullName(user);
            var handle = document.createElement("small");
            handle.textContent = "@" + user.username;
            identity.append(name, handle);
            var add = document.createElement("button");
            add.type = "button";
            add.textContent = "Add friend";
            add.addEventListener("click", async function() {
                add.disabled = true;
                try {
                    await apiRequest("/api/friends", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ username: user.username })
                    });
                    status.textContent = "Added @" + user.username + " to your friends.";
                    resultsList.replaceChildren();
                    await loadFriends();
                } catch (error) {
                    status.textContent = error.message;
                    add.disabled = false;
                }
            });
            item.append(identity, add);
            resultsList.appendChild(item);
        });
    } catch (error) {
        status.textContent = error.message;
    }
});

loadProfile();

function previewSelectedImage(inputId, imageId) {
    var input = document.getElementById(inputId);
    var image = document.getElementById(imageId);

    input.addEventListener("change", function() {
        var file = input.files && input.files[0];
        if (!file || !file.type.startsWith("image/")) return;

        var reader = new FileReader();
        reader.addEventListener("load", function() {
            image.src = reader.result;
        });
        reader.readAsDataURL(file);
    });
}

previewSelectedImage("cover_image_input", "cover_image");
previewSelectedImage("profile_image_input", "profile_image");

var addQuizFolderForm = document.getElementById("add_quiz_folder_form");
var newQuizFolderName = document.getElementById("new_quiz_folder_name");
var quizFoldersList = document.getElementById("quiz_folders_ulists");
var gameFolderSelect = document.getElementById("game_folder");

function addGameFolderOption(folderName) {
    var exists = Array.from(gameFolderSelect.options).some(function(option) {
        return option.value === folderName;
    });
    if (exists) return;

    var option = document.createElement("option");
    option.value = folderName;
    option.textContent = folderName;
    gameFolderSelect.insertBefore(option, gameFolderSelect.querySelector('option[value="create_new"]'));
}

gameFolderSelect.addEventListener("change", function() {
    if (gameFolderSelect.value !== "create_new") return;

    var folderName = window.prompt("Enter a name for the new folder:");
    if (!folderName || !folderName.trim()) {
        gameFolderSelect.value = "";
        return;
    }

    folderName = folderName.trim();
    var existingFolder = Array.from(quizFoldersList.querySelectorAll(".quiz_folder_name")).some(function(folder) {
        return folder.textContent.toLowerCase() === folderName.toLowerCase();
    });

    if (existingFolder) {
        window.alert("A folder with that name already exists.");
        gameFolderSelect.value = "";
        return;
    }

    addGameFolderOption(folderName);
    gameFolderSelect.value = folderName;
    newQuizFolderName.value = folderName;
    addQuizFolderForm.requestSubmit();
});

addQuizFolderForm.addEventListener("submit", function(event) {
    event.preventDefault();

    var folderName = newQuizFolderName.value.trim();
    if (!folderName) return;

    var folder = document.createElement("li");
    var icon = document.createElement("div");
    icon.className = "quiz_folder_icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "📁";

    var name = document.createElement("div");
    name.className = "quiz_folder_name";
    name.textContent = folderName;

    folder.append(icon, name);
    quizFoldersList.appendChild(folder);
    addGameFolderOption(folderName);
    addQuizFolderForm.reset();
    newQuizFolderName.focus();
});
