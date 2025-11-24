using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

public class MainMenuManager : MonoBehaviour
{
    public GameObject trackSelectionPanel;
    public GameObject aboutPanel;

    public void OpenTrackSelectionPanel()
    {
        trackSelectionPanel.SetActive(true);
    }

    public void LoadTrackScene(string sceneName)
    {
        SceneManager.LoadScene(sceneName);
    }

    public void OpenAboutPanel()
    {
        aboutPanel.SetActive(true);
    }

    public void ExitGame()
    {
        #if UNITY_EDITOR
            UnityEditor.EditorApplication.isPlaying = false;
        #else
            Application.Quit();
        #endif
    }
}
