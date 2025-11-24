using UnityEngine;
using UnityEngine.UI;
using System.Collections;

public class RaceManager : MonoBehaviour
{
    public GameObject[] cars;
    public Text countdownText;
    public Text resultsText;
    public Text miniResultsText;

    private int currentCarIndex = 0;
    private int[] lapCounts = new int[3];
    private float[] lapTimes = new float[3];
    private bool[] carActive = new bool[3];

    void Start()
    {
        StartRace();
    }

    public void StartRace()
    {
        StartCoroutine(StartCountdown());
    }

    private IEnumerator StartCountdown()
    {
        countdownText.gameObject.SetActive(true);
        countdownText.text = "3";
        yield return new WaitForSeconds(1f);
        countdownText.text = "2";
        yield return new WaitForSeconds(1f);
        countdownText.text = "1";
        yield return new WaitForSeconds(1f);
        countdownText.text = "GO!";
        yield return new WaitForSeconds(1f);
        countdownText.gameObject.SetActive(false);

        StartCar(0);
    }

    private void StartCar(int carIndex)
    {
        if (carIndex < cars.Length)
        {
            cars[carIndex].SetActive(true);
            carActive[carIndex] = true;
            CarMovement carMovement = cars[carIndex].GetComponent<CarMovement>();
            if (carMovement != null)
            {
                carMovement.enabled = true;
                carMovement.StartMoving();
            }
        }
    }

    public void OnLapCompleted(int carIndex)
    {
        lapCounts[carIndex]++;
        if (lapCounts[carIndex] >= 2 && currentCarIndex < cars.Length - 1)
        {
            currentCarIndex++;
            StartCar(currentCarIndex);
        }

        if (lapCounts[0] >= 3 && lapCounts[1] >= 3 && lapCounts[2] >= 3)
        {
            OnRaceCompleted();
        }
    }

    public void OnRaceCompleted()
    {
        DisplayResults();
    }

    private void DisplayResults()
    {
        string winner = GetWinner();
        resultsText.text = "Winner: " + winner;
    }

    private string GetWinner()
    {
        int winnerIndex = 0;
        for (int i = 1; i < lapTimes.Length; i++)
        {
            if (lapTimes[i] < lapTimes[winnerIndex])
            {
                winnerIndex = i;
            }
        }
        return "Car" + (winnerIndex + 1);
    }
}
